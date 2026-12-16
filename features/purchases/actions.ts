"use server";

import { faltaRazonSocial } from "@/lib/razon-social";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { esRolGlobal } from "@/lib/auth/permissions";
import { exigirEscritura } from "@/lib/auth/guards";
import { conReintentoDeFolio } from "@/lib/folio";
import { formatCLP } from "@/lib/format";

export interface ActionState {
  error?: string;
  ok?: string;
}

type Tx = Prisma.TransactionClient;

/** Compras abarca varias secciones: cada acción declara sobre cuál opera. */
async function requireCompras(seccion: string) {
  return exigirEscritura(seccion);
}

/**
 * Error con mensaje para el usuario, lanzado dentro de una transacción para deshacerla.
 * Cualquier otro error llega como "error inesperado" (y queda en el log).
 */
class ErrorCompra extends Error {}

function mensajeDe(e: unknown, generico: string): string {
  if (e instanceof ErrorCompra) return e.message;
  if ((e as { code?: string } | null)?.code === "P2002") {
    return "Otra persona registró un documento al mismo tiempo. Recarga la página e intenta de nuevo.";
  }
  return generico;
}

const folioOC = (n: number) => `OC-${String(n).padStart(6, "0")}`;

/** Entero ≥ min, o null. Rechaza decimales, NaN, texto y números gigantes. */
function entero(v: unknown, min: number, max = 1_000_000_000): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

function parsearJSON(raw: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(raw ?? ""));
  } catch {
    return undefined;
  }
}

/** Fecha YYYY-MM-DD a mediodía UTC (evita el corrimiento de día por zona horaria). */
function parseFecha(raw: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Bloquea la OC hasta el fin de la transacción y devuelve su estado actual.
 * Recepción, facturación y anulación pasan por acá: sin el bloqueo, dos de ellas a la vez
 * validan contra el mismo "pendiente" y el stock entra dos veces.
 */
async function bloquearOC(tx: Tx, id: string): Promise<string | null> {
  const filas = await tx.$queryRaw<{ estado: string }[]>`
    SELECT "estado"::text AS estado FROM "OrdenCompra" WHERE "id" = ${id} FOR UPDATE`;
  return filas[0]?.estado ?? null;
}

// ─────────────── Costo promedio ponderado ───────────────

/**
 * Recalcula el CPP de los productos que entran, con el stock total (todos los locales) y
 * el costo leídos dentro de la transacción. Si un producto viene en varias líneas, cada una
 * parte del resultado de la anterior. Llamar ANTES de subir el stock.
 */
async function recalcularCPP(tx: Tx, entradas: { productoId: string; cantidad: number; costo: number }[]) {
  const ids = [...new Set(entradas.map((e) => e.productoId))];
  const [stocks, productos] = await Promise.all([
    tx.stockLocal.groupBy({ by: ["productoId"], where: { productoId: { in: ids } }, _sum: { cantidad: true } }),
    tx.producto.findMany({ where: { id: { in: ids } }, select: { id: true, precioCosto: true } }),
  ]);
  const stock = new Map(stocks.map((s) => [s.productoId, Math.max(s._sum.cantidad ?? 0, 0)]));
  const costo = new Map(productos.map((p) => [p.id, p.precioCosto]));

  for (const e of entradas) {
    const s = stock.get(e.productoId) ?? 0;
    const c = costo.get(e.productoId) ?? 0;
    const nuevo = s <= 0 || c <= 0 ? e.costo : Math.round((s * c + e.cantidad * e.costo) / (s + e.cantidad));
    stock.set(e.productoId, s + e.cantidad);
    costo.set(e.productoId, nuevo);
  }
  for (const id of ids) {
    await tx.producto.update({ where: { id }, data: { precioCosto: costo.get(id)! } });
  }
}

/**
 * La factura trae otro precio que la OC para mercadería que ya entró (al costo de la OC):
 * la diferencia se reparte sobre el stock actual del producto. Si parte ya se vendió, el
 * stock que queda absorbe la diferencia completa: es la aproximación estándar del CPP.
 */
async function ajustarCPPPorFactura(tx: Tx, ajustes: { productoId: string; cantidad: number; delta: number }[]) {
  const ids = [...new Set(ajustes.map((a) => a.productoId))];
  if (ids.length === 0) return;
  const [stocks, productos] = await Promise.all([
    tx.stockLocal.groupBy({ by: ["productoId"], where: { productoId: { in: ids } }, _sum: { cantidad: true } }),
    tx.producto.findMany({ where: { id: { in: ids } }, select: { id: true, precioCosto: true } }),
  ]);
  const stock = new Map(stocks.map((s) => [s.productoId, Math.max(s._sum.cantidad ?? 0, 0)]));
  const costo = new Map(productos.map((p) => [p.id, p.precioCosto]));
  for (const a of ajustes) {
    const s = stock.get(a.productoId) ?? 0;
    if (s <= 0) continue; // ya no queda nada que revalorizar
    costo.set(a.productoId, Math.max(0, Math.round((costo.get(a.productoId) ?? 0) + (a.cantidad * a.delta) / s)));
  }
  for (const id of ids) {
    await tx.producto.update({ where: { id }, data: { precioCosto: costo.get(id)! } });
  }
}

/** Último precio pactado con el proveedor, para la lista de precios de compra. */
async function registrarPrecioProveedor(tx: Tx, proveedorId: string, productoId: string, precio: number, origen: string) {
  await tx.precioCompraProveedor.upsert({
    where: { proveedorId_productoId: { proveedorId, productoId } },
    update: { precio, origen },
    create: { proveedorId, productoId, precio, origen },
  });
}

// ─────────────── Orden de compra ───────────────

/** Crea una Orden de Compra (estado ENVIADA) y redirige a su detalle. */
export async function crearOC(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let ocId: string;
  try {
    const session = await requireCompras("compras.ordenes");

    const proveedorId = String(formData.get("proveedorId") ?? "");
    const localDestinoId = esRolGlobal(session.rol)
      ? String(formData.get("localDestinoId") ?? "")
      : (session.localId ?? "");
    const nota = String(formData.get("nota") ?? "").trim().slice(0, 500) || null;

    if (!proveedorId || !localDestinoId) return { error: "Selecciona proveedor y local de destino." };

    // Líneas: enteras y positivas; un mismo producto se consolida en una sola línea. Dos
    // líneas del mismo producto rompen después el máximo devolvible y el costo promedio.
    const crudo = parsearJSON(formData.get("lineas"));
    if (!Array.isArray(crudo) || crudo.length === 0) return { error: "Agrega al menos una línea." };
    if (crudo.length > 300) return { error: "Máximo 300 líneas por OC." };
    const porProducto = new Map<string, { cantidad: number; costoUnitario: number }>();
    for (const l of crudo) {
      const productoId = (l as { productoId?: unknown })?.productoId;
      const cantidad = entero((l as { cantidad?: unknown })?.cantidad, 1, 1_000_000);
      const costoUnitario = entero((l as { costoUnitario?: unknown })?.costoUnitario, 0);
      if (typeof productoId !== "string" || !productoId || cantidad === null || costoUnitario === null) {
        return { error: "Revisa cantidades y costos de las líneas: deben ser números enteros." };
      }
      const previa = porProducto.get(productoId);
      if (previa && previa.costoUnitario !== costoUnitario) {
        return { error: "Un producto aparece dos veces con costos distintos: déjalo en una sola línea." };
      }
      porProducto.set(productoId, { cantidad: (previa?.cantidad ?? 0) + cantidad, costoUnitario });
    }

    const [proveedor, local, productos] = await Promise.all([
      prisma.socioNegocio.findUnique({ where: { id: proveedorId } }),
      prisma.local.findUnique({ where: { id: localDestinoId }, select: { activo: true } }),
      prisma.producto.count({ where: { id: { in: [...porProducto.keys()] }, activo: true } }),
    ]);
    if (!proveedor || !proveedor.activo || proveedor.tipo !== "PROVEEDOR") return { error: "Proveedor inválido." };
    if (!local?.activo) return { error: "Local de destino inválido." };
    if (productos !== porProducto.size) return { error: "Hay productos inexistentes o inactivos en la OC." };
    // La tienda debe tener razón social asignada para operar (lib/razon-social.ts)
    const sinRazonSocial = await faltaRazonSocial(localDestinoId);
    if (sinRazonSocial) return { error: sinRazonSocial };

    // Documentos base (estilo SAP B1): solicitudes de compra copiadas a esta OC
    const rawSol = parsearJSON(formData.get("solicitudIds"));
    const solicitudIds = Array.isArray(rawSol) ? rawSol.filter((s): s is string => typeof s === "string") : [];

    const fechaRequerida = parseFecha(String(formData.get("fechaRequerida") ?? "").trim());
    // Fecha de entrega comprometida por el proveedor (opcional)
    const fechaEntrega = parseFecha(String(formData.get("fechaEntrega") ?? "").trim());

    const oc = await conReintentoDeFolio(() =>
      prisma.$transaction(async (tx) => {
        const max = await tx.ordenCompra.aggregate({ _max: { correlativo: true } });
        const correlativo = (max._max.correlativo ?? 0) + 1;
        const nueva = await tx.ordenCompra.create({
          data: {
            correlativo,
            proveedorId,
            localDestinoId,
            fechaRequerida,
            fechaEntrega,
            nota,
            creadoPorId: session.sub,
            lineas: {
              create: [...porProducto].map(([productoId, l]) => ({ productoId, ...l })),
            },
          },
        });

        // Cerrar y vincular las solicitudes base → arrastre de información. Solo las del
        // mismo local de destino: un id manipulado no puede cerrar solicitudes de otro local.
        if (solicitudIds.length > 0) {
          await tx.solicitudReposicion.updateMany({
            where: {
              id: { in: solicitudIds },
              localId: localDestinoId,
              destino: "PROVEEDOR",
              estado: { in: ["PENDIENTE", "COTIZADA"] },
              proveedorId,
            },
            data: {
              estado: "DESPACHADA",
              ordenCompraId: nueva.id,
              resueltoPorId: session.sub,
              resueltoEn: new Date(),
              notaResolucion: `Copiada a ${folioOC(correlativo)}`,
            },
          });
        }
        return nueva;
      }),
    );
    ocId = oc.id;
  } catch (e) {
    console.error("[crearOC] fallo:", e);
    return { error: mensajeDe(e, "No se pudo crear la OC. Nada se guardó: revisa e intenta de nuevo.") };
  }

  revalidatePath("/dashboard/compras");
  revalidatePath("/dashboard/solicitudes");
  redirect(`/dashboard/compras/${ocId}`);
}

/**
 * Anula una OC sin recepciones. Si ya entró mercadería, el saldo se cierra al registrar la
 * factura con "Facturar lo recibido": anularla dejaría esa mercadería sin factura posible,
 * y la deuda con el proveedor nunca quedaría registrada.
 */
export async function anularOC(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await requireCompras("compras.ordenes");
    const id = String(formData.get("id") ?? "");
    const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 300);

    const oc = await prisma.ordenCompra.findUnique({ where: { id }, select: { localDestinoId: true } });
    if (!oc) return { error: "OC no encontrada." };
    if (!esRolGlobal(session.rol) && session.localId !== oc.localDestinoId) {
      return { error: "No puedes anular una OC de otro local." };
    }

    await prisma.$transaction(async (tx) => {
      const estado = await bloquearOC(tx, id);
      if (estado === "ANULADA") throw new ErrorCompra("Esta OC ya está anulada.");
      if (estado === "CERRADA") throw new ErrorCompra("Esta OC ya está cerrada.");
      const [factura, recibidas, actual] = await Promise.all([
        tx.facturaCompra.findUnique({ where: { ordenCompraId: id }, select: { id: true } }),
        tx.ordenCompraLinea.count({ where: { ordenCompraId: id, cantidadRecibida: { gt: 0 } } }),
        tx.ordenCompra.findUnique({ where: { id }, select: { nota: true } }),
      ]);
      if (factura) throw new ErrorCompra("Esta OC ya tiene factura registrada; no se puede anular.");
      if (recibidas > 0) {
        throw new ErrorCompra(
          "Ya entró mercadería de esta OC: para cerrar el saldo pendiente, registra la factura con «Facturar lo recibido».",
        );
      }
      const nota = motivo ? (actual?.nota ? `${actual.nota}\n[Anulada] ${motivo}` : `[Anulada] ${motivo}`) : actual?.nota;
      await tx.ordenCompra.update({ where: { id }, data: { estado: "ANULADA", nota } });
    });

    revalidatePath("/dashboard/compras");
    revalidatePath("/dashboard/compras/partidas");
    revalidatePath(`/dashboard/compras/${id}`);
    return { ok: "OC anulada." };
  } catch (e) {
    return { error: mensajeDe(e, "No se pudo anular la OC.") };
  }
}

// ─────────────── Recepción ───────────────

/**
 * Recepciona (total o parcialmente) una OC: crea la Entrada/Guía, sube stock,
 * registra movimientos y recalcula el Costo Promedio Ponderado del producto.
 */
export async function recepcionarOC(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await requireCompras("compras.entradas");
    const ocId = String(formData.get("ocId") ?? "");
    const numeroGuia = String(formData.get("numeroGuia") ?? "").trim().slice(0, 60) || null;

    const crudo = parsearJSON(formData.get("recepciones"));
    if (!Array.isArray(crudo)) return { error: "Recepción inválida." };
    // Una línea repetida se suma: validar cada mitad por separado dejaría pasar el doble
    const recibir = new Map<string, number>();
    for (const r of crudo) {
      const lineaId = (r as { lineaId?: unknown })?.lineaId;
      const cantidad = entero((r as { cantidad?: unknown })?.cantidad, 0, 1_000_000);
      if (typeof lineaId !== "string" || cantidad === null) return { error: "Cantidades inválidas." };
      if (cantidad > 0) recibir.set(lineaId, (recibir.get(lineaId) ?? 0) + cantidad);
    }
    if (recibir.size === 0) return { error: "Indica al menos una cantidad a recibir." };

    const oc = await prisma.ordenCompra.findUnique({
      where: { id: ocId },
      select: { id: true, correlativo: true, localDestinoId: true, proveedorId: true },
    });
    if (!oc) return { error: "OC no encontrada." };
    if (!esRolGlobal(session.rol) && session.localId !== oc.localDestinoId) {
      return { error: "Solo el local de destino puede recepcionar." };
    }
    // La tienda debe tener razón social asignada para operar (lib/razon-social.ts)
    const sinRazonSocial = await faltaRazonSocial(oc.localDestinoId);
    if (sinRazonSocial) return { error: sinRazonSocial };

    const correlativoEntrada = await conReintentoDeFolio(() =>
      prisma.$transaction(
        async (tx) => {
          // Con la OC bloqueada, lo pendiente se lee y se valida acá: un doble envío o una
          // recepción simultánea esperan y después ven lo que esta ya recibió.
          const estado = await bloquearOC(tx, oc.id);
          if (estado !== "ENVIADA" && estado !== "RECIBIDA_PARCIAL") {
            throw new ErrorCompra("Esta OC ya no admite recepciones (está anulada, recibida o cerrada).");
          }
          const lineas = await tx.ordenCompraLinea.findMany({
            where: { ordenCompraId: oc.id },
            include: { producto: { select: { nombre: true } } },
          });
          for (const [lineaId, cant] of recibir) {
            const linea = lineas.find((l) => l.id === lineaId);
            if (!linea) throw new ErrorCompra("Línea inválida.");
            const pendiente = linea.cantidad - linea.cantidadRecibida;
            if (cant > pendiente) {
              throw new ErrorCompra(`${linea.producto.nombre}: máximo pendiente ${pendiente}. Recarga la página: puede que alguien ya lo haya recibido.`);
            }
          }
          const efectivas = lineas
            .filter((l) => recibir.has(l.id))
            .map((l) => ({ linea: l, cantidad: recibir.get(l.id)! }));

          const maxE = await tx.entradaCompra.aggregate({ _max: { correlativo: true } });
          const entrada = await tx.entradaCompra.create({
            data: {
              correlativo: (maxE._max.correlativo ?? 0) + 1,
              ordenCompraId: oc.id,
              proveedorId: oc.proveedorId,
              localId: oc.localDestinoId,
              numeroGuia,
              recibidoPorId: session.sub,
            },
          });
          const folioEC = `EC-${String(entrada.correlativo).padStart(6, "0")}`;

          // CPP antes de subir el stock: necesita el stock previo a esta entrada
          await recalcularCPP(
            tx,
            efectivas.map((r) => ({ productoId: r.linea.productoId, cantidad: r.cantidad, costo: r.linea.costoUnitario })),
          );

          await tx.entradaCompraLinea.createMany({
            data: efectivas.map((r) => ({
              entradaId: entrada.id,
              productoId: r.linea.productoId,
              cantidad: r.cantidad,
              costoUnitario: r.linea.costoUnitario,
            })),
          });
          await tx.movimientoInventario.createMany({
            data: efectivas.map((r) => ({
              tipo: "ENTRADA" as const,
              productoId: r.linea.productoId,
              localId: oc.localDestinoId,
              cantidad: r.cantidad,
              usuarioId: session.sub,
              nota: `${folioOC(oc.correlativo)}${numeroGuia ? ` · Guía ${numeroGuia}` : ""}`,
            })),
          });

          for (const r of efectivas) {
            await tx.ordenCompraLinea.update({
              where: { id: r.linea.id },
              data: { cantidadRecibida: { increment: r.cantidad } },
            });
            await tx.stockLocal.upsert({
              where: { productoId_localId: { productoId: r.linea.productoId, localId: oc.localDestinoId } },
              update: { cantidad: { increment: r.cantidad } },
              create: { productoId: r.linea.productoId, localId: oc.localDestinoId, cantidad: r.cantidad },
            });
            await registrarPrecioProveedor(tx, oc.proveedorId, r.linea.productoId, r.linea.costoUnitario, folioEC);
          }

          const completa = lineas.every((l) => l.cantidadRecibida + (recibir.get(l.id) ?? 0) >= l.cantidad);
          await tx.ordenCompra.update({
            where: { id: oc.id },
            data: { estado: completa ? "RECIBIDA" : "RECIBIDA_PARCIAL" },
          });
          return entrada.correlativo;
        },
        // Con Neon cada viaje son ~200 ms y una OC grande hace varios por línea: el tope
        // por defecto (5 s) abortaba recepciones normales a mitad de camino.
        { timeout: 30_000, maxWait: 10_000 },
      ),
    );

    revalidatePath("/dashboard/compras");
    revalidatePath(`/dashboard/compras/${ocId}`);
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/precios");
    return {
      ok: `Entrada EC-${String(correlativoEntrada).padStart(6, "0")} registrada. Stock y costo promedio actualizados.`,
    };
  } catch (e) {
    if (!(e instanceof ErrorCompra)) console.error("[recepcionarOC] fallo inesperado:", e);
    return { error: mensajeDe(e, "Error al recepcionar. Nada se guardó: revisa e intenta de nuevo.") };
  }
}

// ─────────────── Factura de proveedor ───────────────

const IVA = 0.19;

function vencimientoDesde(fechaEmision: Date, condicionPago: string | null): Date | null {
  if (!condicionPago || condicionPago === "CONTADO") return fechaEmision;
  const dias = { "30D": 30, "60D": 60, "90D": 90 }[condicionPago];
  if (!dias) return null;
  const v = new Date(fechaEmision);
  v.setDate(v.getDate() + dias);
  return v;
}

/**
 * Registra la factura del proveedor y cierra la OC. Tres situaciones:
 *  - OC recibida completa → se factura lo recibido, sin más.
 *  - Con pendientes, modo "recibido" → se factura solo lo que llegó y el saldo se cierra
 *    (pediste 10, llegaron 9 y el proveedor factura 9).
 *  - Con pendientes, modo "directa" → la mercadería llega con la factura: se recepciona lo
 *    pendiente (stock + CPP) y se factura todo.
 *
 * Los precios unitarios pueden corregirse según la factura real: la deuda queda con lo
 * facturado, la lista de precios del proveedor se actualiza y, si la mercadería ya había
 * entrado al costo de la OC, la diferencia se lleva al costo promedio.
 */
export async function facturarOC(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await requireCompras("compras.facturas");
    const ocId = String(formData.get("ocId") ?? "");
    const numero = String(formData.get("numero") ?? "").trim().slice(0, 40);
    const fechaRaw = String(formData.get("fechaEmision") ?? "").trim();
    const modo = String(formData.get("modo") ?? "");

    if (!numero) return { error: "Ingresa el número de factura del proveedor." };
    const fechaEmision = fechaRaw ? parseFecha(fechaRaw) : new Date();
    if (!fechaEmision) return { error: "La fecha de emisión no es válida." };
    if (fechaEmision.getTime() > Date.now() + 2 * 86_400_000) {
      return { error: "La fecha de emisión no puede ser futura." };
    }

    const rawPrecios = parsearJSON(formData.get("precios"));
    const precios = new Map<string, number>();
    if (rawPrecios && typeof rawPrecios === "object" && !Array.isArray(rawPrecios)) {
      for (const [lineaId, v] of Object.entries(rawPrecios)) {
        const p = entero(v, 0);
        if (p === null) return { error: "Revisa los precios de la factura: deben ser enteros, sin decimales." };
        precios.set(lineaId, p);
      }
    }

    const oc = await prisma.ordenCompra.findUnique({
      where: { id: ocId },
      select: { id: true, correlativo: true, localDestinoId: true, proveedorId: true, nota: true, proveedor: { select: { condicionPago: true } } },
    });
    if (!oc) return { error: "OC no encontrada." };
    if (!esRolGlobal(session.rol) && session.localId !== oc.localDestinoId) {
      return { error: "Solo el local de destino puede facturar." };
    }

    const resultado = await conReintentoDeFolio(() =>
      prisma.$transaction(
        async (tx) => {
          const estado = await bloquearOC(tx, oc.id);
          if (estado === "ANULADA" || estado === "CERRADA") throw new ErrorCompra("Esta OC ya está anulada o cerrada.");
          const [yaFacturada, repetida] = await Promise.all([
            tx.facturaCompra.findUnique({ where: { ordenCompraId: oc.id }, select: { id: true } }),
            tx.facturaCompra.findFirst({
              where: { proveedorId: oc.proveedorId, numero },
              select: { ordenCompra: { select: { correlativo: true } } },
            }),
          ]);
          if (yaFacturada) throw new ErrorCompra("Esta OC ya tiene factura registrada.");
          if (repetida) {
            throw new ErrorCompra(
              `La factura N° ${numero} de este proveedor ya está registrada (${folioOC(repetida.ordenCompra.correlativo)}).`,
            );
          }

          const lineas = await tx.ordenCompraLinea.findMany({ where: { ordenCompraId: oc.id } });
          const hayPendientes = lineas.some((l) => l.cantidad > l.cantidadRecibida);
          if (hayPendientes && modo !== "recibido" && modo !== "directa") {
            throw new ErrorCompra("Hay mercadería sin recepcionar: elige «Facturar lo recibido» o «Recepción directa».");
          }
          const directa = hayPendientes && modo === "directa";
          const costoFactura = (l: { id: string; costoUnitario: number }) => precios.get(l.id) ?? l.costoUnitario;

          // Qué se factura de cada línea
          const facturadas = lineas
            .map((l) => ({ linea: l, cantidad: directa || !hayPendientes ? l.cantidad : l.cantidadRecibida }))
            .filter((f) => f.cantidad > 0);
          if (facturadas.length === 0) {
            throw new ErrorCompra("No ha llegado nada de esta OC: recepciona primero o usa «Recepción directa».");
          }

          // Recepción directa: lo pendiente entra ahora, al precio de la factura
          if (directa) {
            const pendientes = lineas.filter((l) => l.cantidad > l.cantidadRecibida);
            const maxE = await tx.entradaCompra.aggregate({ _max: { correlativo: true } });
            const entrada = await tx.entradaCompra.create({
              data: {
                correlativo: (maxE._max.correlativo ?? 0) + 1,
                ordenCompraId: oc.id,
                proveedorId: oc.proveedorId,
                localId: oc.localDestinoId,
                numeroGuia: `Factura ${numero}`,
                recibidoPorId: session.sub,
              },
            });
            const items = pendientes.map((l) => ({
              linea: l,
              cantidad: l.cantidad - l.cantidadRecibida,
              costo: costoFactura(l),
            }));
            await recalcularCPP(tx, items.map((i) => ({ productoId: i.linea.productoId, cantidad: i.cantidad, costo: i.costo })));
            await tx.entradaCompraLinea.createMany({
              data: items.map((i) => ({ entradaId: entrada.id, productoId: i.linea.productoId, cantidad: i.cantidad, costoUnitario: i.costo })),
            });
            for (const i of items) {
              await tx.ordenCompraLinea.update({ where: { id: i.linea.id }, data: { cantidadRecibida: i.linea.cantidad } });
              await tx.stockLocal.upsert({
                where: { productoId_localId: { productoId: i.linea.productoId, localId: oc.localDestinoId } },
                update: { cantidad: { increment: i.cantidad } },
                create: { productoId: i.linea.productoId, localId: oc.localDestinoId, cantidad: i.cantidad },
              });
              await tx.movimientoInventario.create({
                data: {
                  tipo: "ENTRADA",
                  productoId: i.linea.productoId,
                  localId: oc.localDestinoId,
                  cantidad: i.cantidad,
                  usuarioId: session.sub,
                  nota: `${folioOC(oc.correlativo)} · Factura ${numero} (recepción directa)`,
                },
              });
            }
          }

          // Lo que entró antes al costo de la OC y se factura a otro precio: ajustar el CPP
          await ajustarCPPPorFactura(
            tx,
            lineas
              .filter((l) => l.cantidadRecibida > 0 && costoFactura(l) !== l.costoUnitario)
              .map((l) => ({ productoId: l.productoId, cantidad: l.cantidadRecibida, delta: costoFactura(l) - l.costoUnitario })),
          );
          for (const f of facturadas) {
            await registrarPrecioProveedor(tx, oc.proveedorId, f.linea.productoId, costoFactura(f.linea), `Factura ${numero}`);
          }

          const neto = facturadas.reduce((n, f) => n + f.cantidad * costoFactura(f.linea), 0);
          const netoOC = facturadas.reduce((n, f) => n + f.cantidad * f.linea.costoUnitario, 0);
          const iva = Math.round(neto * IVA);

          const maxF = await tx.facturaCompra.aggregate({ _max: { correlativo: true } });
          const factura = await tx.facturaCompra.create({
            data: {
              correlativo: (maxF._max.correlativo ?? 0) + 1,
              numero,
              ordenCompraId: oc.id,
              proveedorId: oc.proveedorId,
              esRecepcionDirecta: directa,
              neto,
              iva,
              total: neto + iva,
              fechaEmision,
              fechaVencimiento: vencimientoDesde(fechaEmision, oc.proveedor.condicionPago),
              creadoPorId: session.sub,
              lineas: {
                create: facturadas.map((f) => ({
                  productoId: f.linea.productoId,
                  cantidad: f.cantidad,
                  costoUnitario: costoFactura(f.linea),
                })),
              },
            },
          });

          const saldoCerrado = hayPendientes && !directa;
          await tx.ordenCompra.update({
            where: { id: oc.id },
            data: {
              estado: "CERRADA",
              ...(saldoCerrado
                ? { nota: `${oc.nota ? `${oc.nota}\n` : ""}[Saldo pendiente cerrado al facturar lo recibido · Factura ${numero}]` }
                : {}),
            },
          });
          return { correlativo: factura.correlativo, diferencia: neto - netoOC, saldoCerrado };
        },
        { timeout: 30_000, maxWait: 10_000 },
      ),
    );

    revalidatePath("/dashboard/compras");
    revalidatePath(`/dashboard/compras/${ocId}`);
    revalidatePath("/dashboard/compras/facturas");
    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/precios");
    const extra = [
      resultado.saldoCerrado ? "Saldo pendiente cerrado" : "",
      resultado.diferencia !== 0
        ? `Diferencia contra la OC: ${resultado.diferencia > 0 ? "+" : "−"}${formatCLP(Math.abs(resultado.diferencia))} neto`
        : "",
    ].filter(Boolean);
    return {
      ok: `Factura FC-${String(resultado.correlativo).padStart(6, "0")} registrada. OC cerrada.${extra.length ? ` ${extra.join(" · ")}.` : ""}`,
    };
  } catch (e) {
    if (!(e instanceof ErrorCompra)) console.error("[facturarOC] fallo inesperado:", e);
    return { error: mensajeDe(e, "Error al registrar la factura. Nada se guardó.") };
  }
}

/** Solo administración y encargados marcan pagos, y el encargado solo los de su local. */
async function exigirPagoFactura(id: string) {
  const session = await requireCompras("compras.facturas");
  if (!esRolGlobal(session.rol) && session.rol !== "JEFE_LOCAL") return null;
  const factura = await prisma.facturaCompra.findUnique({
    where: { id },
    select: { estado: true, ordenCompra: { select: { localDestinoId: true } } },
  });
  if (!factura) return null;
  if (!esRolGlobal(session.rol) && factura.ordenCompra.localDestinoId !== session.localId) return null;
  return { session, factura };
}

/** Marca una factura como pagada, dejando quién y cuándo. */
export async function marcarFacturaPagada(formData: FormData) {
  try {
    const id = String(formData.get("id") ?? "");
    const ok = await exigirPagoFactura(id);
    if (!ok) return;
    await prisma.facturaCompra.updateMany({
      where: { id, estado: "ABIERTA" },
      data: { estado: "PAGADA", pagadaEn: new Date(), pagadaPorId: ok.session.sub },
    });
    revalidatePath("/dashboard/compras/facturas");
  } catch (e) {
    console.error("[marcarFacturaPagada] fallo:", e);
  }
}

/** Deshace un "pagada" marcado por error: vuelve a cuentas por pagar. */
export async function deshacerPagoFactura(formData: FormData) {
  try {
    const id = String(formData.get("id") ?? "");
    const ok = await exigirPagoFactura(id);
    if (!ok) return;
    await prisma.facturaCompra.updateMany({
      where: { id, estado: "PAGADA" },
      data: { estado: "ABIERTA", pagadaEn: null, pagadaPorId: null },
    });
    revalidatePath("/dashboard/compras/facturas");
  } catch (e) {
    console.error("[deshacerPagoFactura] fallo:", e);
  }
}

// ─────────────── Nota de crédito ───────────────

/** Nota de crédito por devolución: baja stock y rebaja la deuda registrada. */
export async function crearNotaCredito(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await requireCompras("compras.notas-credito");
    const facturaId = String(formData.get("facturaId") ?? "");
    const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 300);
    if (!motivo) return { error: "Indica el motivo de la devolución." };

    const crudo = parsearJSON(formData.get("lineas"));
    if (!Array.isArray(crudo)) return { error: "Líneas inválidas." };
    // Un producto repetido se suma, para que el máximo devolvible se mida sobre el total
    const devolver = new Map<string, number>();
    for (const l of crudo) {
      const productoId = (l as { productoId?: unknown })?.productoId;
      const cantidad = entero((l as { cantidad?: unknown })?.cantidad, 0, 1_000_000);
      if (typeof productoId !== "string" || cantidad === null) return { error: "Cantidades inválidas." };
      if (cantidad > 0) devolver.set(productoId, (devolver.get(productoId) ?? 0) + cantidad);
    }
    if (devolver.size === 0) return { error: "Indica al menos una cantidad a devolver." };

    const factura = await prisma.facturaCompra.findUnique({
      where: { id: facturaId },
      select: { numero: true, ordenCompra: { select: { localDestinoId: true } } },
    });
    if (!factura) return { error: "Factura no disponible." };
    if (!esRolGlobal(session.rol) && session.localId !== factura.ordenCompra.localDestinoId) {
      return { error: "Solo el local de destino puede registrar la devolución." };
    }
    const localId = factura.ordenCompra.localDestinoId;

    const correlativoNC = await conReintentoDeFolio(() =>
      prisma.$transaction(async (tx) => {
        // Factura bloqueada: dos devoluciones a la vez no pueden pasar ambas el máximo
        const filas = await tx.$queryRaw<{ estado: string }[]>`
          SELECT "estado"::text AS estado FROM "FacturaCompra" WHERE "id" = ${facturaId} FOR UPDATE`;
        if (!filas[0] || filas[0].estado === "ANULADA") throw new ErrorCompra("Factura no disponible.");

        const [lineasF, lineasNC] = await Promise.all([
          tx.facturaCompraLinea.findMany({ where: { facturaId }, include: { producto: { select: { nombre: true } } } }),
          tx.notaCreditoLinea.findMany({ where: { notaCredito: { facturaId } }, select: { productoId: true, cantidad: true } }),
        ]);

        const items: { productoId: string; cantidad: number; costoUnitario: number }[] = [];
        for (const [productoId, cantidad] of devolver) {
          const delProducto = lineasF.filter((x) => x.productoId === productoId);
          if (delProducto.length === 0) throw new ErrorCompra("Un producto no pertenece a la factura.");
          const facturado = delProducto.reduce((n, x) => n + x.cantidad, 0);
          const devuelto = lineasNC.filter((x) => x.productoId === productoId).reduce((n, x) => n + x.cantidad, 0);
          const nombre = delProducto[0].producto.nombre;
          if (cantidad > facturado - devuelto) {
            throw new ErrorCompra(`${nombre}: máximo devolvible ${facturado - devuelto}.`);
          }
          // Descontar solo si alcanza, en una sola sentencia (nada de leer y después restar)
          const { count } = await tx.stockLocal.updateMany({
            where: { productoId, localId, cantidad: { gte: cantidad } },
            data: { cantidad: { decrement: cantidad } },
          });
          if (count !== 1) throw new ErrorCompra(`${nombre}: no hay stock suficiente en el local para devolver ${cantidad}.`);
          items.push({ productoId, cantidad, costoUnitario: delProducto[0].costoUnitario });
        }

        const netoNC = items.reduce((n, i) => n + i.cantidad * i.costoUnitario, 0);
        const maxNC = await tx.notaCredito.aggregate({ _max: { correlativo: true } });
        const nc = await tx.notaCredito.create({
          data: {
            correlativo: (maxNC._max.correlativo ?? 0) + 1,
            facturaId,
            motivo,
            total: netoNC + Math.round(netoNC * IVA),
            creadoPorId: session.sub,
            lineas: { create: items },
          },
        });
        await tx.movimientoInventario.createMany({
          data: items.map((i) => ({
            tipo: "AJUSTE" as const,
            productoId: i.productoId,
            localId,
            cantidad: -i.cantidad,
            usuarioId: session.sub,
            nota: `NC-${String(nc.correlativo).padStart(6, "0")} · Devolución a proveedor (Factura ${factura.numero})`,
          })),
        });
        return nc.correlativo;
      }),
    );

    revalidatePath("/dashboard/compras/facturas");
    revalidatePath(`/dashboard/compras/facturas/${facturaId}`);
    revalidatePath("/dashboard/inventario");
    return { ok: `Nota de crédito NC-${String(correlativoNC).padStart(6, "0")} registrada. Stock rebajado.` };
  } catch (e) {
    if (!(e instanceof ErrorCompra)) console.error("[crearNotaCredito] fallo inesperado:", e);
    return { error: mensajeDe(e, "Error al registrar la nota de crédito. Nada se guardó.") };
  }
}

// ─────────────── Precios de compra ───────────────

/**
 * Guarda (o borra, si se deja vacío) el precio de compra manual
 * de un producto para un proveedor.
 */
export async function guardarPrecioCompra(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireCompras("inventario.precios-compra");
    const proveedorId = String(formData.get("proveedorId") ?? "");
    const productoId = String(formData.get("productoId") ?? "");
    const precioRaw = String(formData.get("precio") ?? "").trim();

    if (!proveedorId || !productoId) return { error: "Datos incompletos." };

    // Vacío = quitar el precio de la lista
    if (precioRaw === "") {
      await prisma.precioCompraProveedor.deleteMany({ where: { proveedorId, productoId } });
      revalidatePath("/dashboard/compras/precios");
      return { ok: "Precio eliminado." };
    }

    const precio = Number(precioRaw);
    if (!Number.isInteger(precio) || precio < 0) return { error: "Precio inválido: usa un entero sin decimales." };

    const [proveedor, producto] = await Promise.all([
      prisma.socioNegocio.findUnique({ where: { id: proveedorId }, select: { tipo: true } }),
      prisma.producto.findUnique({ where: { id: productoId }, select: { id: true } }),
    ]);
    if (proveedor?.tipo !== "PROVEEDOR" || !producto) return { error: "Proveedor o producto inválido." };

    await prisma.precioCompraProveedor.upsert({
      where: { proveedorId_productoId: { proveedorId, productoId } },
      update: { precio, origen: "Manual" },
      create: { proveedorId, productoId, precio, origen: "Manual" },
    });

    revalidatePath("/dashboard/compras/precios");
    return { ok: "Precio guardado." };
  } catch {
    return { error: "Error al guardar el precio." };
  }
}

/**
 * Importación masiva de precios de compra de UN proveedor desde CSV.
 * Recibe líneas ya parseadas [{sku, precio}] y hace upsert por proveedor+SKU.
 */
export async function importarPreciosCompra(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await requireCompras("inventario.precios-compra");
    const proveedorId = String(formData.get("proveedorId") ?? "");
    const lineas = parsearJSON(formData.get("lineas")) as { sku: string; precio: number }[] | undefined;
    if (!proveedorId) return { error: "Proveedor no indicado." };
    if (!Array.isArray(lineas) || lineas.length === 0) {
      return { error: "El archivo no tiene filas con precios." };
    }
    if (lineas.length > 1000) return { error: "Máximo 1.000 filas por importación." };

    const proveedor = await prisma.socioNegocio.findUnique({ where: { id: proveedorId } });
    if (!proveedor || !proveedor.activo || proveedor.tipo !== "PROVEEDOR") {
      return { error: "Proveedor inválido." };
    }

    const [productos, existentes] = await Promise.all([
      prisma.producto.findMany({ select: { id: true, sku: true } }),
      prisma.precioCompraProveedor.findMany({ where: { proveedorId } }),
    ]);
    const porSku = new Map(productos.map((p) => [p.sku.toUpperCase(), p.id]));
    const precioActual = new Map(existentes.map((e) => [e.productoId, e.precio]));

    // Consolidar filas válidas con cambio real (1 por producto, gana la última)
    const cambios = new Map<string, number>();
    let sinCambio = 0;
    let omitidas = 0;
    for (const l of lineas) {
      const sku = String(l?.sku ?? "").trim().toUpperCase();
      const precio = Math.trunc(Number(l?.precio));
      const productoId = sku ? porSku.get(sku) : undefined;
      if (!productoId || !Number.isFinite(precio) || precio <= 0) {
        omitidas++;
        continue;
      }
      if (precioActual.get(productoId) === precio) {
        sinCambio++;
        continue;
      }
      cambios.set(productoId, precio);
    }

    // 2 consultas en vez de N upserts (Neon: cada round-trip cuesta ~200 ms)
    if (cambios.size > 0) {
      const ids = [...cambios.keys()];
      await prisma.$transaction([
        prisma.precioCompraProveedor.deleteMany({
          where: { proveedorId, productoId: { in: ids } },
        }),
        prisma.precioCompraProveedor.createMany({
          data: ids.map((productoId) => ({
            proveedorId,
            productoId,
            precio: cambios.get(productoId)!,
            origen: "Import CSV",
          })),
        }),
      ]);
    }
    const actualizados = cambios.size;

    revalidatePath("/dashboard/compras/precios");
    return {
      ok: `${actualizados} precio${actualizados === 1 ? "" : "s"} actualizado${
        actualizados === 1 ? "" : "s"
      } para ${proveedor.nombreFantasia ?? proveedor.razonSocial} · ${sinCambio} sin cambio${
        omitidas > 0 ? ` · ${omitidas} filas omitidas` : ""
      }.`,
    };
  } catch {
    return { error: "Error al importar los precios de compra." };
  }
}
