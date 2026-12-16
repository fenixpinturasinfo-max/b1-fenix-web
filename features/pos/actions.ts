"use server";

import { faltaRazonSocial } from "@/lib/razon-social";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { esRolGlobal, puedeEscribir, puedeVer } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { excedeLimite, registrarIntento } from "@/lib/limite";
import { exigirEscritura } from "@/lib/auth/guards";
import { esperadoEnCaja, TIPOS_MOV, type TipoMovCaja } from "./caja";
import { enviarCorreo } from "@/lib/email";
import { resolverDescuento } from "@/features/descuentos/resolver";
import { montoDesdePorcentaje } from "@/lib/descuento";
import { lineasEmisor } from "@/lib/emisor";
import { normalizarRut } from "@/lib/rut";
import { conReintentoDeFolio } from "@/lib/folio";
import { cajaAbiertaBloqueada } from "./cajaBloqueo";

export interface ActionState {
  error?: string;
  ok?: string;
  ventaCorrelativo?: string;
  ventaId?: string;
  /** Total realmente cobrado, recalculado desde la BD. El cliente no debe suponerlo. */
  ventaTotal?: number;
}

/** Operar la caja exige nivel Total en Ventas › POS. */
async function requirePos() {
  return exigirEscritura("ventas.pos");
}

function resolverLocal(
  session: { rol: string; localId: string | null },
  localIdForm: string,
): string | null {
  if (esRolGlobal(session.rol)) return localIdForm || null;
  return session.localId;
}

// ─────────────── Caja ───────────────

export async function abrirCaja(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await requirePos();
    const localId = resolverLocal(session, String(formData.get("localId") ?? ""));
    const montoApertura = Math.trunc(Number(formData.get("montoApertura") ?? -1));

    if (!localId) return { error: "Local inválido." };
    // La tienda debe tener razón social asignada para operar (lib/razon-social.ts)
    const sinRazonSocial = await faltaRazonSocial(localId);
    if (sinRazonSocial) return { error: sinRazonSocial };
    if (montoApertura < 0 || Number.isNaN(montoApertura)) {
      return { error: "Ingresa el efectivo inicial (puede ser 0)." };
    }

    const abierta = await prisma.cajaSesion.findFirst({
      where: { localId, usuarioId: session.sub, estado: "ABIERTA" },
    });
    if (abierta) return { error: "Ya tienes una caja abierta en este local." };

    await prisma.cajaSesion.create({
      data: { localId, usuarioId: session.sub, montoApertura },
    });

    revalidatePath("/dashboard/pos");
    return { ok: "Caja abierta." };
  } catch {
    return { error: "Error al abrir la caja." };
  }
}

/**
 * Registra un movimiento de efectivo del turno (sangría, gasto o ingreso).
 * Solo el dueño de la caja: es su arqueo el que queda afectado.
 */
export async function registrarMovimientoCaja(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await requirePos();
    const cajaId = String(formData.get("cajaId") ?? "");
    const tipo = String(formData.get("tipo") ?? "") as TipoMovCaja;
    const monto = Math.trunc(Number(formData.get("monto") ?? 0));
    const motivo = String(formData.get("motivo") ?? "").trim();

    if (!TIPOS_MOV.some((t) => t.valor === tipo)) return { error: "Tipo inválido." };
    if (!Number.isFinite(monto) || monto <= 0) return { error: "Ingresa un monto mayor a 0." };
    if (motivo.length < 3) return { error: "Escribe el motivo: sin él nadie puede auditarlo." };

    const caja = await prisma.cajaSesion.findUnique({
      where: { id: cajaId },
      include: {
        ventas: { where: { estado: "COMPLETADA", medioPago: "EFECTIVO" } },
        movimientos: true,
      },
    });
    if (!caja || caja.estado !== "ABIERTA" || caja.usuarioId !== session.sub) {
      return { error: "Caja no encontrada o ya cerrada." };
    }

    // Validar y crear en la misma transacción: dos envíos simultáneos pasarían los dos
    // el chequeo y dejarían la caja en negativo. Es la única invariante de dinero acá.
    const resultado = await prisma.$transaction(async (tx) => {
      if (!(await cajaAbiertaBloqueada(tx, caja.id))) return { cerrada: true as const };
      if (tipo !== "INGRESO") {
        const [ventas, movs] = await Promise.all([
          tx.venta.findMany({
            where: { cajaSesionId: caja.id, estado: "COMPLETADA", medioPago: "EFECTIVO" },
            select: { total: true },
          }),
          tx.movimientoCaja.findMany({ where: { cajaSesionId: caja.id } }),
        ]);
        const disponible = esperadoEnCaja(
          caja.montoApertura,
          ventas.reduce((n, v) => n + v.total, 0),
          movs,
        );
        if (monto > disponible) return { cerrada: false as const };
      }
      await tx.movimientoCaja.create({
        data: { cajaSesionId: caja.id, tipo, monto, motivo, usuarioId: session.sub },
      });
      return null;
    });

    if (resultado?.cerrada) return { error: "Caja no encontrada o ya cerrada." };
    if (resultado) {
      // Sin cifra: con arqueo ciego, decir cuánto "debería haber" le daría al cajero el
      // número a declarar al cierre. Se dice que no alcanza, no cuánto hay.
      return { error: "Ese monto supera el efectivo que debería haber en la caja. Revisa el monto." };
    }

    revalidatePath("/dashboard/pos");
    return { ok: "Movimiento registrado." };
  } catch {
    return { error: "Error al registrar el movimiento." };
  }
}

export async function cerrarCaja(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let cerradaId: string;
  try {
    const session = await requirePos();
    const cajaId = String(formData.get("cajaId") ?? "");
    const crudo = String(formData.get("montoCierre") ?? "").trim();
    const montoCierre = Math.trunc(Number(crudo));
    const notaCierre = String(formData.get("notaCierre") ?? "").trim().slice(0, 200) || null;

    if (crudo === "" || !Number.isFinite(montoCierre) || montoCierre < 0) {
      return { error: "Ingresa el efectivo contado." };
    }

    const caja = await prisma.cajaSesion.findUnique({ where: { id: cajaId } });
    if (!caja || caja.estado !== "ABIERTA" || caja.usuarioId !== session.sub) {
      return { error: "Caja no encontrada o ya cerrada." };
    }

    // Arqueo ciego: el esperado se calcula recién acá, con la caja bloqueada, y el cajero
    // lo ve solo después de declarar lo contado. Bloquearla hace que una venta en curso
    // termine antes (y quede en el arqueo) y que un doble envío no cierre dos veces.
    const cerro = await prisma.$transaction(async (tx) => {
      if (!(await cajaAbiertaBloqueada(tx, caja.id))) return false;
      const [ventas, movs] = await Promise.all([
        tx.venta.aggregate({
          where: { cajaSesionId: caja.id, estado: "COMPLETADA", medioPago: "EFECTIVO" },
          _sum: { total: true },
        }),
        tx.movimientoCaja.findMany({ where: { cajaSesionId: caja.id }, select: { tipo: true, monto: true } }),
      ]);
      const montoEsperado = esperadoEnCaja(caja.montoApertura, ventas._sum.total ?? 0, movs);
      await tx.cajaSesion.update({
        where: { id: caja.id },
        data: {
          estado: "CERRADA",
          montoCierre,
          montoEsperado,
          diferencia: montoCierre - montoEsperado,
          notaCierre,
          cerradaEn: new Date(),
        },
      });
      return true;
    });
    if (!cerro) return { error: "La caja ya estaba cerrada." };
    cerradaId = caja.id;
  } catch {
    return { error: "Error al cerrar la caja." };
  }

  revalidatePath("/dashboard/pos");
  // El resultado del arqueo se muestra en el POS, ya con la caja cerrada
  redirect(`/dashboard/pos?cerrada=${cerradaId}`);
}

// ─────────────── Boleta por correo ───────────────

export async function enviarBoletaEmail(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    // Se envía desde el cierre de venta del POS y desde el detalle en Boletas: basta con
    // tener acceso a cualquiera de los dos.
    const session = await getSession();
    if (
      !session ||
      !((await puedeEscribir(session.rol, "ventas.pos")) || (await puedeVer(session.rol, "ventas.boletas")))
    ) {
      return { error: "No autorizado." };
    }
    const ventaId = String(formData.get("ventaId") ?? "");
    const email = String(formData.get("email") ?? "").trim().toLowerCase();

    if (!ventaId || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return { error: "Ingresa un correo válido." };
    }

    const venta = await prisma.venta.findUnique({
      where: { id: ventaId },
      include: {
        local: { include: { razonSocial: true } },
        usuario: true,
        detalle: { include: { producto: true } },
      },
    });
    if (!venta) return { error: "Boleta no encontrada." };
    if (!esRolGlobal(session.rol) && venta.localId !== session.localId) {
      return { error: "No autorizado." };
    }
    if (venta.estado === "ANULADA") return { error: "Esta boleta está anulada: no se puede enviar." };

    // El correo sale con la marca de Fenix hacia cualquier dirección: sin tope, la acción
    // serviría para mandar correos en masa desde nuestra cuenta.
    const claveLimite = `boleta-email:${session.sub}`;
    if (await excedeLimite(claveLimite, 30, 60)) {
      return { error: "Enviaste muchas boletas en la última hora. Intenta más tarde." };
    }

    const clp = new Intl.NumberFormat("es-CL", {
      style: "currency",
      currency: "CLP",
      maximumFractionDigits: 0,
    });
    const escapar = (t: string) =>
      t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const folio = escapar(`${venta.local.codigo}-${String(venta.correlativo).padStart(6, "0")}`);
    const filas = venta.detalle
      .map(
        (d) => `<tr>
          <td style="padding:6px 0;border-top:1px solid #eee;">${escapar(d.producto.nombre)}<br>
            <span style="color:#888;font-size:12px;">${clp.format(d.precioUnitario)} c/u</span></td>
          <td style="padding:6px 0;border-top:1px solid #eee;text-align:center;">${d.cantidad}</td>
          <td style="padding:6px 0;border-top:1px solid #eee;text-align:right;"><b>${clp.format(d.subtotal)}</b></td>
        </tr>`,
      )
      .join("");

    const emisor = lineasEmisor(venta.local.razonSocial);
    const emisorHtml = emisor
      ? `<p style="margin:4px 0;font-size:12px;color:#555;"><b>${escapar(emisor[0])}</b><br>${emisor.slice(1).map(escapar).join("<br>")}</p>`
      : "";

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:420px;margin:0 auto;color:#101828;">
        <div style="text-align:center;padding:16px 0;">
          <h2 style="margin:0;">PINTURAS FENIX</h2>
          ${emisorHtml}
          <p style="margin:4px 0;color:#555;">${escapar(venta.local.nombre)}<br>
          <span style="font-size:12px;">${escapar(`${venta.local.direccion}, ${venta.local.comuna}`)}</span></p>
        </div>
        <div style="text-align:center;border-top:1px dashed #ccc;border-bottom:1px dashed #ccc;padding:12px 0;margin-bottom:12px;">
          <p style="margin:0;font-size:12px;color:#888;text-transform:uppercase;">Boleta de venta</p>
          <p style="margin:4px 0;font-size:26px;font-weight:bold;font-family:monospace;">${folio}</p>
          <p style="margin:0;font-size:12px;color:#888;">${new Intl.DateTimeFormat("es-CL", { dateStyle: "long", timeStyle: "short", timeZone: "America/Santiago" }).format(venta.creadoEn)}<br>Atendido por ${escapar(venta.usuario.nombre)}</p>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tr style="color:#888;font-size:12px;text-transform:uppercase;">
            <th align="left">Producto</th><th>Cant</th><th align="right">Subtotal</th>
          </tr>
          ${filas}
        </table>
        <div style="border-top:1px dashed #ccc;margin-top:12px;padding-top:10px;font-size:14px;">
          ${
            venta.descuento > 0
              ? `<p style="margin:4px 0;color:#555;">Subtotal
                   <span style="float:right;">${clp.format(venta.subtotal)}</span></p>
                 <p style="margin:4px 0;color:#b45309;">Descuento
                   <span style="float:right;">−${clp.format(venta.descuento)}</span></p>`
              : ""
          }
          <p style="display:flex;justify-content:space-between;margin:4px 0;">
            <span style="font-size:18px;font-weight:bold;">TOTAL &nbsp;</span>
            <span style="font-size:18px;font-weight:bold;float:right;">${clp.format(venta.total)}</span>
          </p>
          <p style="margin:4px 0;color:#555;">Medio de pago: ${MEDIO_LABEL[venta.medioPago] ?? venta.medioPago}</p>
        </div>
        <p style="text-align:center;color:#aaa;font-size:12px;margin-top:24px;">
          ¡Gracias por tu compra! · Instagram @pinturas.fenix
        </p>
      </div>`;

    const envio = await enviarCorreo({
      para: email,
      asunto: `Boleta ${folio} · Pinturas Fenix`,
      html,
    });
    // El motivo real ya viene traducido desde lib/email.ts (credenciales, host, etc.).
    if (!envio.ok) return { error: envio.error };

    await registrarIntento(claveLimite);
    // Registro para estadísticas de envío
    await prisma.emailBoleta.create({ data: { ventaId: venta.id, email } });

    return { ok: `Boleta enviada a ${email}.` };
  } catch {
    return { error: "Error al enviar la boleta." };
  }
}

// ─────────────── Cliente de la venta ───────────────

export interface ClientePos {
  id: string;
  nombre: string;
  rut: string;
  /** Descuento pactado en la ficha. 0 = cliente con ficha pero sin descuento. */
  descuentoPorcentaje: number;
}

/**
 * Busca la ficha de cliente por RUT, para el campo del POS.
 *
 * Devuelve solo lo que la caja necesita mostrar. El porcentaje que viaja acá es
 * informativo: al cobrar, `registrarVenta` vuelve a leer la ficha y calcula el descuento
 * contra el subtotal real. Un RUT sin ficha no es un error de la venta: se avisa y se
 * sigue vendiendo sin descuento, como a cualquier cliente de paso.
 */
export async function buscarClientePos(
  rutRaw: string,
): Promise<{ cliente?: ClientePos; aviso?: string; error?: string }> {
  try {
    await requirePos();
    const rut = normalizarRut(rutRaw);
    if (!rut) return { error: "RUT inválido. Formato: 12345678-9." };

    const c = await prisma.socioNegocio.findFirst({
      where: { rut, tipo: "CLIENTE", activo: true },
      select: {
        id: true,
        rut: true,
        razonSocial: true,
        nombreFantasia: true,
        descuentoPorcentaje: true,
      },
    });
    if (!c) return { aviso: "RUT sin ficha de cliente: la venta sigue sin descuento." };

    return {
      cliente: {
        id: c.id,
        nombre: c.nombreFantasia ?? c.razonSocial,
        rut: c.rut,
        descuentoPorcentaje: c.descuentoPorcentaje,
      },
    };
  } catch {
    return { error: "No se pudo buscar el cliente." };
  }
}

// ─────────────── Venta ───────────────

interface LineaVenta {
  productoId: string;
  cantidad: number;
}

const MEDIO_LABEL: Record<string, string> = {
  EFECTIVO: "Efectivo",
  DEBITO: "Débito",
  CREDITO: "Crédito",
  TRANSFERENCIA: "Transferencia",
};

const MEDIOS = ["EFECTIVO", "DEBITO", "CREDITO", "TRANSFERENCIA"] as const;
type Medio = (typeof MEDIOS)[number];

/** Tope por línea: un error de tipeo (10000 en vez de 10) no debe pasar como venta. */
const MAX_CANTIDAD = 9999;

/**
 * Lee el carro que manda el navegador. Cada línea debe ser un producto con una cantidad
 * entera positiva; las repetidas se suman (un mismo producto en dos líneas haría que la
 * validación de stock mirara cada una por separado). `null` = carro malformado.
 */
function leerLineas(json: string): LineaVenta[] | null {
  let crudo: unknown;
  try {
    crudo = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(crudo) || crudo.length > 200) return null;
  const suma = new Map<string, number>();
  for (const l of crudo) {
    const productoId = (l as { productoId?: unknown })?.productoId;
    const cantidad = (l as { cantidad?: unknown })?.cantidad;
    if (typeof productoId !== "string" || !productoId) return null;
    if (typeof cantidad !== "number" || !Number.isInteger(cantidad) || cantidad < 1) return null;
    suma.set(productoId, (suma.get(productoId) ?? 0) + cantidad);
  }
  const lineas = [...suma].map(([productoId, cantidad]) => ({ productoId, cantidad }));
  return lineas.every((l) => l.cantidad <= MAX_CANTIDAD) ? lineas : null;
}

export async function registrarVenta(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await requirePos();

    const cajaId = String(formData.get("cajaId") ?? "");
    const medioPago = String(formData.get("medioPago") ?? "") as Medio;
    // Marca comercial: no entra en ningún cálculo, así que no hay nada que validar
    // más allá de su presencia. El total lo sigue definiendo la lista de precios.
    const premium = formData.get("premium") === "on";
    const lineas = leerLineas(String(formData.get("lineas") ?? "[]"));
    if (!lineas) return { error: "Carro inválido: revisa las cantidades." };

    if (!MEDIOS.includes(medioPago)) return { error: "Selecciona el medio de pago." };
    if (lineas.length === 0) return { error: "El carro está vacío." };

    const caja = await prisma.cajaSesion.findUnique({ where: { id: cajaId } });
    if (!caja || caja.estado !== "ABIERTA" || caja.usuarioId !== session.sub) {
      return { error: "Necesitas una caja abierta para vender." };
    }
    const localId = caja.localId;
    // La tienda debe tener razón social asignada para operar (lib/razon-social.ts)
    const sinRazonSocial = await faltaRazonSocial(localId);
    if (sinRazonSocial) return { error: sinRazonSocial };

    // Precios reales desde la BD (nunca del cliente)
    const ids = lineas.map((l) => l.productoId);
    const productos = await prisma.producto.findMany({
      where: { id: { in: ids }, activo: true },
    });
    if (productos.length !== ids.length) return { error: "Hay productos inválidos en el carro." };

    const porId = new Map(productos.map((p) => [p.id, p]));
    const subtotal = lineas.reduce(
      (n, l) => n + porId.get(l.productoId)!.precioVenta * l.cantidad,
      0,
    );

    // ── Cliente con ficha ──
    // El porcentaje se relee de la ficha, nunca del formulario: lo que manda el navegador
    // es solo el id. Si la ficha se desactivó con el POS abierto, mejor frenar con un
    // mensaje claro que cobrar un total distinto al que el cajero tiene en pantalla.
    const clienteId = String(formData.get("clienteId") ?? "") || null;
    let cliente: { id: string; nombre: string; porcentaje: number } | null = null;
    if (clienteId) {
      const c = await prisma.socioNegocio.findFirst({
        where: { id: clienteId, tipo: "CLIENTE", activo: true },
        select: { id: true, razonSocial: true, nombreFantasia: true, descuentoPorcentaje: true },
      });
      if (!c) {
        return { error: "La ficha del cliente ya no está disponible. Quita el RUT y vuelve a cobrar." };
      }
      cliente = { id: c.id, nombre: c.nombreFantasia ?? c.razonSocial, porcentaje: c.descuentoPorcentaje };
    }
    const descuentoCliente = cliente ? montoDesdePorcentaje(subtotal, cliente.porcentaje) : 0;

    // ── Descuento sobre el total ──
    // Se resuelve contra `subtotal`, que es el que acaba de recalcularse con los precios
    // de la base: es la única cifra en la que se puede confiar para medir el tramo libre
    // del cajero, y también la que impide que un vale viejo deje el total en negativo.
    // El pactado del cliente entra como piso ya autorizado; no se suma con el manual,
    // se aplica el mayor de los dos.
    const descuentoPedido = Math.round(Number(formData.get("descuento") ?? 0));
    const resuelto = await resolverDescuento({
      base: subtotal,
      pedido: descuentoPedido,
      vale: String(formData.get("valeDescuento") ?? ""),
      operador: { id: session.sub, rol: session.rol },
      descuentoCliente,
    });
    if (!resuelto.ok) return { error: resuelto.error };

    const { descuento, autorizadorId: descuentoAutorizadoPorId } = resuelto.valor;
    const descuentoMotivo =
      descuento > 0
        ? String(formData.get("descuentoMotivo") ?? "").trim().slice(0, 120) ||
          // Sin motivo escrito y sin autorizador, el descuento es el pactado de la ficha:
          // que la boleta lo diga sola, para que el reporte no muestre rebajas mudas.
          (descuentoAutorizadoPorId === null && cliente
            ? `Pactado cliente ${cliente.porcentaje}%`
            : null)
        : null;

    const total = subtotal - descuento;

    const resultado = await conReintentoDeFolio(() => prisma.$transaction(async (tx) => {
      // La caja se bloquea hasta el final de la venta: un cierre simultáneo espera, y su
      // arqueo ya incluye esta boleta. Si el cierre ganó, la venta no entra en caja cerrada.
      if (!(await cajaAbiertaBloqueada(tx, caja.id))) throw new Error("CAJA_CERRADA");

      // Descontar stock solo si alcanza, en una sola sentencia: leer y después restar deja
      // pasar dos ventas simultáneas del último tarro y el stock queda en negativo.
      for (const l of lineas) {
        const { count } = await tx.stockLocal.updateMany({
          where: { productoId: l.productoId, localId, cantidad: { gte: l.cantidad } },
          data: { cantidad: { decrement: l.cantidad } },
        });
        if (count !== 1) {
          const stock = await tx.stockLocal.findUnique({
            where: { productoId_localId: { productoId: l.productoId, localId } },
            select: { cantidad: true },
          });
          throw new Error(
            `STOCK:${porId.get(l.productoId)!.nombre} (disponible: ${stock?.cantidad ?? 0})`,
          );
        }
      }

      // Correlativo por local
      const max = await tx.venta.aggregate({
        where: { localId },
        _max: { correlativo: true },
      });
      const correlativo = (max._max.correlativo ?? 0) + 1;

      const venta = await tx.venta.create({
        data: {
          correlativo,
          localId,
          usuarioId: session.sub,
          cajaSesionId: caja.id,
          clienteId: cliente?.id ?? null,
          medioPago,
          subtotal,
          descuento,
          descuentoAutorizadoPorId,
          descuentoMotivo,
          total,
          premium,
          detalle: {
            create: lineas.map((l) => {
              const p = porId.get(l.productoId)!;
              return {
                productoId: l.productoId,
                cantidad: l.cantidad,
                precioUnitario: p.precioVenta,
                // Costo congelado: el margen histórico no debe cambiar si mañana sube el costo
                costoUnitario: p.precioCosto,
                subtotal: p.precioVenta * l.cantidad,
              };
            }),
          },
        },
      });

      // Movimientos de inventario por la venta
      for (const l of lineas) {
        await tx.movimientoInventario.create({
          data: {
            tipo: "SALIDA_VENTA",
            productoId: l.productoId,
            localId,
            cantidad: -l.cantidad,
            usuarioId: session.sub,
            ventaId: venta.id,
          },
        });
      }

      const local = await tx.local.findUnique({ where: { id: localId } });
      return {
        folio: `${local?.codigo ?? ""}-${String(correlativo).padStart(6, "0")}`,
        ventaId: venta.id,
      };
    }));

    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/inventario");
    return {
      ok: "Venta registrada.",
      ventaCorrelativo: resultado.folio,
      ventaId: resultado.ventaId,
      ventaTotal: total,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.startsWith("STOCK:")) {
      return { error: `Stock insuficiente: ${msg.slice(6)}` };
    }
    if (msg === "CAJA_CERRADA") {
      return { error: "Tu caja se cerró mientras cobrabas: abre caja de nuevo para vender." };
    }
    return { error: "Error al registrar la venta." };
  }
}

// ─────────────── Anulación ───────────────

/** Día calendario en Chile (YYYY-MM-DD): "el mismo día" es el de la tienda, no el del servidor. */
function diaChile(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(d);
}

/**
 * Anula una boleta del día.
 *
 * Devuelve el stock con movimientos de entrada espejo (el kardex explica por qué volvió),
 * o —si la boleta cobró retiros de una cuenta abierta— reabre esos retiros, porque esa
 * boleta nunca movió stock. La venta queda ANULADA y deja de contar en reportes y arqueos,
 * que solo suman COMPLETADA.
 *
 * Solo el mismo día: pasado el día, la boleta ya está en cierres y reportes consolidados,
 * y corregirla es una devolución con su propio documento, no borrar la historia.
 */
export async function anularVenta(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    let session;
    try {
      session = await exigirEscritura("ventas.anular");
    } catch {
      return { error: "No tienes permiso para anular boletas." };
    }
    const ventaId = String(formData.get("ventaId") ?? "");
    const motivo = String(formData.get("motivo") ?? "").trim().slice(0, 200);
    if (motivo.length < 5) {
      return { error: "Escribe el motivo de la anulación (mínimo 5 caracteres)." };
    }

    const venta = await prisma.venta.findUnique({
      where: { id: ventaId },
      select: {
        id: true,
        estado: true,
        localId: true,
        creadoEn: true,
        correlativo: true,
        medioPago: true,
        cajaSesionId: true,
        local: { select: { codigo: true } },
        detalle: { select: { productoId: true, cantidad: true } },
        retirosCuenta: { select: { id: true } },
      },
    });
    if (!venta) return { error: "Boleta no encontrada." };
    if (!esRolGlobal(session.rol) && venta.localId !== session.localId) {
      return { error: "No puedes anular una boleta de otro local." };
    }
    if (venta.estado === "ANULADA") return { error: "Esta boleta ya está anulada." };
    if (diaChile(venta.creadoEn) !== diaChile(new Date())) {
      return { error: "Solo se pueden anular boletas del día. Para una venta anterior, registra una devolución." };
    }

    const folio = `${venta.local.codigo}-${String(venta.correlativo).padStart(6, "0")}`;

    const cajaAbierta = await prisma.$transaction(async (tx) => {
      // Con la caja tomada, la anulación no se cruza con su cierre: o el arqueo ya la
      // descuenta, o se firmó antes y la anulación queda fuera de él.
      const abierta = venta.cajaSesionId ? await cajaAbiertaBloqueada(tx, venta.cajaSesionId) : false;

      const anulada = await tx.venta.updateMany({
        where: { id: venta.id, estado: "COMPLETADA" },
        data: { estado: "ANULADA", anuladaEn: new Date(), anuladaPorId: session.sub, motivoAnulacion: motivo },
      });
      if (anulada.count !== 1) throw new Error("YA_ANULADA");

      if (venta.retirosCuenta.length > 0) {
        // Cobro de cuenta abierta: la mercadería sigue donde el cliente y la deuda vuelve
        // a la cuenta. Devolver stock acá lo inflaría: salió con cada retiro.
        await tx.retiroCuenta.updateMany({
          where: { ventaId: venta.id },
          data: { estado: "ABIERTO", ventaId: null, cobradoEn: null },
        });
      } else {
        for (const l of venta.detalle) {
          await tx.stockLocal.upsert({
            where: { productoId_localId: { productoId: l.productoId, localId: venta.localId } },
            update: { cantidad: { increment: l.cantidad } },
            create: { productoId: l.productoId, localId: venta.localId, cantidad: l.cantidad },
          });
          await tx.movimientoInventario.create({
            data: {
              tipo: "ENTRADA",
              productoId: l.productoId,
              localId: venta.localId,
              cantidad: l.cantidad,
              usuarioId: session.sub,
              ventaId: venta.id,
              nota: `Anulación boleta ${folio} · ${motivo}`,
            },
          });
        }
      }
      return abierta;
    });

    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/pos/boletas");
    revalidatePath(`/dashboard/pos/boletas/${venta.id}`);
    revalidatePath("/dashboard/inventario");

    const aviso =
      venta.medioPago === "EFECTIVO" && !cajaAbierta
        ? " La caja de esta venta ya estaba cerrada: si devuelves el efectivo, regístralo como gasto en una caja abierta."
        : "";
    return { ok: `Boleta ${folio} anulada.${aviso}` };
  } catch (e) {
    if (e instanceof Error && e.message === "YA_ANULADA") return { error: "Esta boleta ya está anulada." };
    return { error: "No se pudo anular la boleta. Nada se modificó." };
  }
}
