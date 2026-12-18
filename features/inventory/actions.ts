"use server";

import { faltaRazonSocial } from "@/lib/razon-social";
import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { esRolGlobal } from "@/lib/auth/permissions";
import { exigirEscritura } from "@/lib/auth/guards";
import { lineaDesdeTexto } from "@/lib/linea";
import { normalizarImagenProducto } from "@/lib/imagen-producto";
import { getConfiguracionGeneral, ofertasHabilitadas } from "@/lib/configuracion";
import { COL_STOCK, HOJA_TIENDA, LARGO_UBICACION, MAX_FILAS_IMPORT } from "@/lib/plantilla-productos";

export interface ActionState {
  error?: string;
  ok?: string;
}

// El permiso lo define el perfil sobre cada sección (Configuración › Perfiles).
// Ocultar el botón no basta: la acción se puede llamar igual desde la consola.

/** Valida que el usuario pueda operar sobre ese local. */
function validaLocal(session: { rol: string; localId: string | null }, localId: string) {
  if (esRolGlobal(session.rol)) return true;
  return session.localId === localId;
}

function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

/** Crea un producto nuevo. El catálogo es compartido por todos los locales y la tienda online. */
export async function crearProducto(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await exigirEscritura("inventario.productos");

    const nombre = String(formData.get("nombre") ?? "").trim();
    const marca = String(formData.get("marca") ?? "").trim();
    const categoriaId = String(formData.get("categoriaId") ?? "");
    const skuRaw = String(formData.get("sku") ?? "").trim().toUpperCase();
    const codigoBarra = String(formData.get("codigoBarra") ?? "").trim() || null;
    const tipo = String(formData.get("tipo") ?? "").trim() || null;
    const unidad = String(formData.get("unidad") ?? "").trim().toUpperCase() || null;
    const linea = lineaDesdeTexto(formData.get("linea"));
    const precioVenta = Math.trunc(Number(formData.get("precioVenta") ?? 0));
    const precioCosto = Math.trunc(Number(formData.get("precioCosto") ?? 0));
    const imagenRes = normalizarImagenProducto(String(formData.get("imagen") ?? ""));

    if (!nombre || !marca || !categoriaId || precioVenta <= 0) {
      return { error: "Completa nombre, marca, categoría y precio de venta." };
    }
    if (precioCosto < 0) return { error: "El precio costo no puede ser negativo." };
    if (imagenRes.error) return { error: imagenRes.error };
    const imagen = imagenRes.valor ?? null;

    // SKU: usa el ingresado o genera uno a partir de marca + correlativo
    let sku = skuRaw;
    if (!sku) {
      const prefijo = marca.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "PRD";
      const count = await prisma.producto.count({ where: { sku: { startsWith: prefijo } } });
      sku = `${prefijo}-${String(count + 1).padStart(3, "0")}`;
    }
    const skuExiste = await prisma.producto.findUnique({ where: { sku } });
    if (skuExiste) return { error: `El SKU ${sku} ya existe (${skuExiste.nombre}).` };

    if (codigoBarra) {
      const cbExiste = await prisma.producto.findUnique({ where: { codigoBarra } });
      if (cbExiste) return { error: `El código de barra ya está asignado a ${cbExiste.nombre}.` };
    }

    // Slug único
    let slug = slugify(nombre);
    if (await prisma.producto.findUnique({ where: { slug } })) {
      slug = `${slug}-${sku.toLowerCase()}`;
    }

    const producto = await prisma.producto.create({
      data: { nombre, marca, categoriaId, tipo, unidad, linea, sku, codigoBarra, slug, precioVenta, precioCosto, imagen },
    });

    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/precios");
    revalidatePath("/dashboard/pos"); // el POS cachea la grilla de precios
    revalidatePath("/"); // la landing es ISR (5 min): sin esto el producto nuevo tarda en aparecer
    return { ok: `Producto creado: ${producto.nombre} (SKU ${producto.sku}). Ingresa su stock con un movimiento de Entrada.` };
  } catch {
    return { error: "Error al crear el producto." };
  }
}

/** Edita la ficha maestra. Afecta a todos los locales y a la tienda online. */
export async function editarProducto(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await exigirEscritura("inventario.productos");

    const productoId = String(formData.get("productoId") ?? "");
    const nombre = String(formData.get("nombre") ?? "").trim();
    const marca = String(formData.get("marca") ?? "").trim();
    const categoriaId = String(formData.get("categoriaId") ?? "");
    const codigoBarra = String(formData.get("codigoBarra") ?? "").trim() || null;
    const tipo = String(formData.get("tipo") ?? "").trim() || null;
    const unidad = String(formData.get("unidad") ?? "").trim().toUpperCase() || null;
    const linea = lineaDesdeTexto(formData.get("linea"));
    const precioVenta = Math.trunc(Number(formData.get("precioVenta") ?? 0));
    const precioCosto = Math.trunc(Number(formData.get("precioCosto") ?? 0));
    const imagenRes = normalizarImagenProducto(String(formData.get("imagen") ?? ""));
    const activo = formData.get("activo") === "on";

    if (!productoId) return { error: "Producto no indicado." };
    if (!nombre || !marca || !categoriaId || precioVenta <= 0) {
      return { error: "Completa nombre, marca, categoría y precio de venta." };
    }
    if (precioCosto < 0) return { error: "El precio costo no puede ser negativo." };
    if (imagenRes.error) return { error: imagenRes.error };
    const imagen = imagenRes.valor ?? null;

    if (codigoBarra) {
      const cbExiste = await prisma.producto.findUnique({ where: { codigoBarra } });
      if (cbExiste && cbExiste.id !== productoId) {
        return { error: `El código de barra ya está asignado a ${cbExiste.nombre}.` };
      }
    }

    await prisma.producto.update({
      where: { id: productoId },
      data: { nombre, marca, categoriaId, tipo, unidad, linea, codigoBarra, precioVenta, precioCosto, imagen, activo },
    });

    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/precios");
    revalidatePath("/dashboard/pos"); // el POS cachea la grilla de precios
    revalidatePath("/");
    return { ok: `Producto actualizado${activo ? "" : " y desactivado (oculto en POS y tienda)"}.` };
  } catch {
    return { error: "Error al editar el producto." };
  }
}

export async function actualizarParametros(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await exigirEscritura("inventario.productos");
    const productoId = String(formData.get("productoId") ?? "");
    const localId = String(formData.get("localId") ?? "");
    const stockMin = Number(formData.get("stockMin") ?? 0);
    const stockMaxRaw = String(formData.get("stockMax") ?? "");
    const ubicacion = String(formData.get("ubicacion") ?? "").trim() || null;

    if (!productoId || !localId) return { error: "Datos incompletos." };
    if (!validaLocal(session, localId)) return { error: "No puedes editar otro local." };
    if (stockMin < 0) return { error: "El stock mínimo no puede ser negativo." };
    const stockMax = stockMaxRaw === "" ? null : Number(stockMaxRaw);
    if (stockMax !== null && stockMax < stockMin) {
      return { error: "El stock máximo debe ser mayor o igual al mínimo." };
    }

    await prisma.stockLocal.upsert({
      where: { productoId_localId: { productoId, localId } },
      update: { stockMin, stockMax, ubicacion },
      create: { productoId, localId, cantidad: 0, stockMin, stockMax, ubicacion },
    });

    revalidatePath("/dashboard/inventario");
    return { ok: "Parámetros guardados." };
  } catch {
    return { error: "Error al guardar." };
  }
}

// ──────────────── Documento de movimiento (multi-línea, estilo OC) ────────────────

/** Una línea del documento: un artículo con su cantidad y costo unitario. */
export interface LineaMovimiento {
  productoId: string;
  cantidad: number;
  costoUnitario: number;
}

const MAX_LINEAS_MOVIMIENTO = 100;

const TIPOS_MOVIMIENTO = [
  "ENTRADA",
  "AJUSTE_POSITIVO",
  "AJUSTE_NEGATIVO",
  "MERMA",
  "TRANSFERENCIA",
] as const;
type TipoDocumento = (typeof TIPOS_MOVIMIENTO)[number];

const ETIQUETA_TIPO: Record<TipoDocumento, string> = {
  ENTRADA: "Entrada",
  AJUSTE_POSITIVO: "Ajuste +",
  AJUSTE_NEGATIVO: "Ajuste −",
  MERMA: "Merma",
  TRANSFERENCIA: "Transferencia",
};

/** true si el tipo suma stock en el local de origen. */
const suma = (tipo: TipoDocumento) => tipo === "ENTRADA" || tipo === "AJUSTE_POSITIVO";

function parseLineas(raw: string): LineaMovimiento[] | null {
  let datos: unknown;
  try {
    datos = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(datos)) return null;
  const lineas: LineaMovimiento[] = [];
  for (const item of datos) {
    if (typeof item !== "object" || item === null) return null;
    const l = item as Record<string, unknown>;
    const productoId = String(l.productoId ?? "");
    const cantidad = Math.trunc(Number(l.cantidad ?? 0));
    const costoUnitario = Math.max(0, Math.trunc(Number(l.costoUnitario ?? 0)));
    if (!productoId || !Number.isFinite(cantidad) || cantidad <= 0) return null;
    lineas.push({ productoId, cantidad, costoUnitario });
  }
  return lineas;
}

/**
 * Registra un documento de movimiento con N líneas en una sola transacción:
 * entradas, ajustes +/−, mermas y transferencias entre locales.
 * Todas las líneas comparten tipo, local y nota — igual que una Orden de Compra.
 */
export async function registrarDocumentoMovimiento(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await exigirEscritura("inventario.registrar");

    const tipo = String(formData.get("tipo") ?? "") as TipoDocumento;
    const localId = String(formData.get("localId") ?? "");
    const localDestinoId = String(formData.get("localDestinoId") ?? "");
    let nota = String(formData.get("nota") ?? "").trim() || null;

    if (!TIPOS_MOVIMIENTO.includes(tipo)) return { error: "Tipo de movimiento inválido." };
    if (!localId) return { error: "Selecciona el local." };
    if (!validaLocal(session, localId)) return { error: "No puedes operar otro local." };
    // La tienda debe tener razón social asignada para operar (lib/razon-social.ts)
    const sinRazonSocial = await faltaRazonSocial(localId);
    if (sinRazonSocial) return { error: sinRazonSocial };

    const lineas = parseLineas(String(formData.get("lineas") ?? "[]"));
    if (!lineas) return { error: "Hay líneas con datos inválidos. Revisa las cantidades." };
    if (lineas.length === 0) return { error: "Agrega al menos un artículo al documento." };
    if (lineas.length > MAX_LINEAS_MOVIMIENTO) {
      return { error: `Máximo ${MAX_LINEAS_MOVIMIENTO} líneas por documento.` };
    }
    if (new Set(lineas.map((l) => l.productoId)).size !== lineas.length) {
      return { error: "Hay un artículo repetido en el documento. Consolida sus cantidades." };
    }

    if (tipo === "TRANSFERENCIA") {
      if (!localDestinoId) return { error: "Selecciona el local de destino." };
      if (localDestinoId === localId) {
        return { error: "El local de destino debe ser distinto al de origen." };
      }
      const destino = await prisma.local.findFirst({
        where: { id: localDestinoId, activo: true },
        select: { id: true, razonSocial: { select: { id: true, razonSocial: true } } },
      });
      if (!destino) return { error: "El local de destino no existe o está inactivo." };
      // El destino también opera: recibe stock a nombre de su empresa
      const destinoSinRazonSocial = await faltaRazonSocial(localDestinoId);
      if (destinoSinRazonSocial) return { error: destinoSinRazonSocial };

      // Entre tiendas de distinta razón social la transferencia es, legalmente, una venta
      // entre empresas. Qué hacer lo decide Configuración › General. Si alguna tienda aún
      // no tiene razón social asignada, no hay con qué comparar y se trata como interna.
      const origen = await prisma.local.findUnique({
        where: { id: localId },
        select: { razonSocial: { select: { id: true, razonSocial: true } } },
      });
      const rsOrigen = origen?.razonSocial;
      const rsDestino = destino.razonSocial;
      if (rsOrigen && rsDestino && rsOrigen.id !== rsDestino.id) {
        const { transferenciasEntreEmpresas: politica } = await getConfiguracionGeneral();
        if (politica === "BLOQUEAR") {
          return {
            error: `No se puede transferir entre razones sociales distintas (${rsOrigen.razonSocial} → ${rsDestino.razonSocial}). Debe hacerse como venta y compra.`,
          };
        }
        if (politica === "AVISAR") {
          // La marca queda en la nota del documento: se ve en el historial de movimientos
          // y le sirve a contabilidad para emitir la guía o factura entre empresas.
          const marca = `[Entre razones sociales: ${rsOrigen.razonSocial} → ${rsDestino.razonSocial}]`;
          nota = nota ? `${marca} ${nota}` : marca;
        }
      }
    }

    // Los productos deben existir y estar activos
    const productos = await prisma.producto.findMany({
      where: { id: { in: lineas.map((l) => l.productoId) }, activo: true },
      select: { id: true, nombre: true, sku: true, precioCosto: true },
    });
    if (productos.length !== lineas.length) {
      return { error: "Alguno de los artículos ya no está disponible. Recarga la página." };
    }
    const porId = new Map(productos.map((p) => [p.id, p]));

    // Pre-validación de stock: mejor un error completo que una transacción a medias
    if (!suma(tipo)) {
      const stocks = await prisma.stockLocal.findMany({
        where: { localId, productoId: { in: lineas.map((l) => l.productoId) } },
        select: { productoId: true, cantidad: true },
      });
      const disponible = new Map(stocks.map((s) => [s.productoId, s.cantidad]));
      const faltantes = lineas
        .filter((l) => (disponible.get(l.productoId) ?? 0) < l.cantidad)
        .map(
          (l) =>
            `${porId.get(l.productoId)!.sku} (pide ${l.cantidad}, hay ${disponible.get(l.productoId) ?? 0})`,
        );
      if (faltantes.length > 0) {
        return { error: `Stock insuficiente en ${faltantes.length} línea${faltantes.length === 1 ? "" : "s"}: ${faltantes.join(" · ")}.` };
      }
    }

    await prisma.$transaction(async (tx) => {
      for (const l of lineas) {
        if (tipo === "ENTRADA" || tipo === "AJUSTE_POSITIVO") {
          await tx.stockLocal.upsert({
            where: { productoId_localId: { productoId: l.productoId, localId } },
            update: { cantidad: { increment: l.cantidad } },
            create: { productoId: l.productoId, localId, cantidad: l.cantidad },
          });
          await tx.movimientoInventario.create({
            data: {
              tipo: tipo === "ENTRADA" ? "ENTRADA" : "AJUSTE",
              productoId: l.productoId,
              localId,
              cantidad: l.cantidad,
              usuarioId: session.sub,
              nota,
            },
          });
          // Solo una entrada con costo recalcula el CPP (mismo criterio que la recepción de OC).
          // Un ajuste de conteo no aporta costo nuevo, así que no lo toca.
          if (tipo === "ENTRADA" && l.costoUnitario > 0) {
            const agg = await tx.stockLocal.aggregate({
              where: { productoId: l.productoId },
              _sum: { cantidad: true },
            });
            // El stock ya incluye esta entrada: descontarla para obtener el saldo previo
            const stockPrevio = Math.max((agg._sum.cantidad ?? 0) - l.cantidad, 0);
            const costoActual = porId.get(l.productoId)!.precioCosto;
            const nuevoCosto =
              stockPrevio <= 0 || costoActual <= 0
                ? l.costoUnitario
                : Math.round(
                    (stockPrevio * costoActual + l.cantidad * l.costoUnitario) /
                      (stockPrevio + l.cantidad),
                  );
            await tx.producto.update({
              where: { id: l.productoId },
              data: { precioCosto: nuevoCosto },
            });
          }
        } else if (tipo === "AJUSTE_NEGATIVO" || tipo === "MERMA") {
          const actual = await tx.stockLocal.findUnique({
            where: { productoId_localId: { productoId: l.productoId, localId } },
            select: { cantidad: true },
          });
          if (!actual || actual.cantidad < l.cantidad) {
            throw new Error(
              `Stock insuficiente de ${porId.get(l.productoId)!.sku} (disponible: ${actual?.cantidad ?? 0}).`,
            );
          }
          await tx.stockLocal.update({
            where: { productoId_localId: { productoId: l.productoId, localId } },
            data: { cantidad: { decrement: l.cantidad } },
          });
          await tx.movimientoInventario.create({
            data: {
              tipo: tipo === "MERMA" ? "MERMA" : "AJUSTE",
              productoId: l.productoId,
              localId,
              cantidad: -l.cantidad,
              usuarioId: session.sub,
              nota,
            },
          });
        } else {
          const actual = await tx.stockLocal.findUnique({
            where: { productoId_localId: { productoId: l.productoId, localId } },
            select: { cantidad: true },
          });
          if (!actual || actual.cantidad < l.cantidad) {
            throw new Error(
              `Stock insuficiente de ${porId.get(l.productoId)!.sku} para transferir (disponible: ${actual?.cantidad ?? 0}).`,
            );
          }
          await tx.stockLocal.update({
            where: { productoId_localId: { productoId: l.productoId, localId } },
            data: { cantidad: { decrement: l.cantidad } },
          });
          await tx.stockLocal.upsert({
            where: {
              productoId_localId: { productoId: l.productoId, localId: localDestinoId },
            },
            update: { cantidad: { increment: l.cantidad } },
            create: { productoId: l.productoId, localId: localDestinoId, cantidad: l.cantidad },
          });
          const salida = await tx.movimientoInventario.create({
            data: {
              tipo: "TRANSFERENCIA_SALIDA",
              productoId: l.productoId,
              localId,
              cantidad: -l.cantidad,
              usuarioId: session.sub,
              nota,
            },
          });
          await tx.movimientoInventario.create({
            data: {
              tipo: "TRANSFERENCIA_ENTRADA",
              productoId: l.productoId,
              localId: localDestinoId,
              cantidad: l.cantidad,
              usuarioId: session.sub,
              transferenciaPar: salida.id,
              nota,
            },
          });
        }
      }
    });

    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/inventario/movimientos");
    revalidatePath("/dashboard/inventario/registrar");
    if (tipo === "ENTRADA") revalidatePath("/dashboard/precios");
    revalidatePath("/"); // la landing muestra disponibilidad por local

    const unidades = lineas.reduce((t, l) => t + l.cantidad, 0);
    return {
      ok: `${ETIQUETA_TIPO[tipo]} registrada: ${lineas.length} línea${lineas.length === 1 ? "" : "s"} · ${unidades} unidad${unidades === 1 ? "" : "es"}${
        tipo === "ENTRADA" ? " · costo promedio actualizado" : ""
      }.`,
    };
  } catch (e) {
    // Los errores de stock lanzados dentro de la transacción sí son informativos
    const msg = e instanceof Error && e.message.startsWith("Stock insuficiente") ? e.message : null;
    return { error: msg ?? "Error al registrar el documento de movimiento." };
  }
}

// ─────────────────────── Carga masiva de productos (.xlsx) ───────────────────────

export interface FilaPreview {
  fila: number;
  sku: string;
  nombre: string;
  marca: string;
  categoria: string;
  precioVenta: number;
  estado: "NUEVO" | "ACTUALIZA" | "SIN_CAMBIO" | "ERROR";
  motivo?: string;
  /** Cambio de parámetros de la tienda, legible: "Mín 0 → 5 · Ubicación → Pasillo 2". */
  stock?: string;
}

export interface PreviewState {
  error?: string;
  filas?: FilaPreview[];
  payload?: string;
  /** Tienda de la planilla (hoja oculta), si trae columnas de stock. */
  tienda?: string;
  resumen?: { nuevos: number; actualiza: number; sinCambio: number; errores: number; stock: number };
}

/** Mínimo, máximo y ubicación de un producto en una tienda. */
interface ParametrosStock {
  stockMin: number;
  stockMax: number | null;
  ubicacion: string | null;
}

/** Lo que viaja de la vista previa a "Aplicar". */
interface PayloadImport {
  localId: string | null;
  filas: FilaAplicar[];
}

/** Fila ya validada y normalizada, lista para crear o actualizar en la BD. */
interface FilaAplicar {
  sku: string;
  slug: string;
  nombre: string;
  marca: string;
  categoriaId: string;
  tipo: string | null;
  unidad: string | null;
  linea: "AUTOMOTRIZ" | "DECORATIVA" | null;
  codigoBarra: string | null;
  precioVenta: number;
  precioCosto: number;
  precioAnterior: number | null;
  imagen: string | null;
  destacado: boolean;
  esNuevo: boolean;
  /** El producto no cambia: solo sus parámetros de la tienda. */
  soloStock?: boolean;
  stock?: ParametrosStock;
}

function celdaTexto(v: unknown): string {
  if (v == null) return "";
  // Celda con fórmula: vale su resultado calculado, no el texto de la fórmula.
  if (typeof v === "object" && "result" in (v as Record<string, unknown>)) {
    return celdaTexto((v as { result: unknown }).result);
  }
  if (typeof v === "object" && "text" in (v as Record<string, unknown>)) {
    return String((v as { text: unknown }).text ?? "").trim();
  }
  if (typeof v === "object" && "richText" in (v as Record<string, unknown>)) {
    const partes = (v as { richText: { text: string }[] }).richText;
    return partes.map((p) => p.text).join("").trim();
  }
  return String(v).trim();
}

function celdaNumero(v: unknown): number | null {
  const texto = celdaTexto(v);
  if (!texto) return null;
  const n = Number(texto.replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * Entero ≥ 0 estricto para stock mínimo/máximo: "5" o 5 sirven; "5,5", "-1" o "abc" no
 * (`celdaNumero` convertiría "abc" en 0 y bajaría el mínimo sin que nadie lo note).
 * `undefined` = celda vacía; `null` = valor inválido.
 */
function celdaEnteroStock(v: unknown): number | null | undefined {
  const texto = celdaTexto(v);
  if (!texto) return undefined;
  if (!/^\d{1,7}(\.0+)?$/.test(texto)) return null;
  return Math.round(Number(texto));
}

/** Valida y normaliza los parámetros leídos o recibidos. Devuelve el error para el usuario. */
function validarParametros(p: ParametrosStock): string | null {
  if (!Number.isInteger(p.stockMin) || p.stockMin < 0) return "Stock mínimo no válido: usa un entero, 0 o mayor.";
  if (p.stockMax !== null && (!Number.isInteger(p.stockMax) || p.stockMax < 0)) {
    return "Stock máximo no válido: usa un entero, 0 o mayor (o déjalo vacío).";
  }
  if (p.stockMax !== null && p.stockMax < p.stockMin) return "El stock máximo debe ser mayor o igual al mínimo.";
  if (p.ubicacion !== null && p.ubicacion.length > LARGO_UBICACION) {
    return `La ubicación tiene más de ${LARGO_UBICACION} caracteres.`;
  }
  return null;
}

function describirCambioStock(antes: ParametrosStock, despues: ParametrosStock): string {
  const partes: string[] = [];
  const v = (n: number | null) => (n === null ? "—" : String(n));
  if (antes.stockMin !== despues.stockMin) partes.push(`Mín ${antes.stockMin} → ${despues.stockMin}`);
  if (antes.stockMax !== despues.stockMax) partes.push(`Máx ${v(antes.stockMax)} → ${v(despues.stockMax)}`);
  if (antes.ubicacion !== despues.ubicacion) partes.push(`Ubicación → ${despues.ubicacion ?? "(vacía)"}`);
  return partes.join(" · ");
}

/** Precio en CLP: entero. Un Excel con fórmulas (costo + 10 %) trae decimales. */
function celdaPrecio(v: unknown): number | null {
  const n = celdaNumero(v);
  return n === null ? null : Math.round(n);
}

const COL = {
  sku: "SKU",
  codigoBarra: "Código de barra",
  nombre: "Nombre",
  marca: "Marca",
  categoria: "Categoría",
  unidad: "Unidad de Medida",
  tipo: "Tipo",
  precioCosto: "Precio costo",
  precioVenta: "Precio venta",
  precioAnterior: "Precio anterior (oferta)",
  imagen: "Imagen (URL)",
  destacado: "Destacado (Sí/No)",
  linea: "Línea",
} as const;

/** Lee el .xlsx subido, valida cada fila y arma la vista previa (nada se guarda todavía). */
export async function previsualizarImportacionProductos(
  _prev: PreviewState,
  formData: FormData,
): Promise<PreviewState> {
  try {
    const session = await exigirEscritura("inventario.productos");

    const archivo = formData.get("archivo");
    if (!(archivo instanceof File) || archivo.size === 0) {
      return { error: "Selecciona un archivo .xlsx." };
    }

    const workbook = new ExcelJS.Workbook();
    try {
      // El .d.ts de exceljs declara su propio tipo `Buffer` (shim para cuando no
      // hay @types/node), que no coincide estructuralmente con el Buffer real.
      const buffer = Buffer.from(await archivo.arrayBuffer());
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await workbook.xlsx.load(buffer as any);
    } catch {
      return {
        error:
          "No pude leer el archivo. Debe ser el .xlsx de la plantilla, sin convertirlo a otro formato.",
      };
    }

    const hoja = workbook.getWorksheet("Productos") ?? workbook.worksheets[0];
    if (!hoja) return { error: "El archivo no tiene una hoja de productos." };

    const indice: Record<string, number> = {};
    hoja.getRow(1).eachCell((cell, colNumber) => {
      indice[celdaTexto(cell.value)] = colNumber;
    });
    // Ofertas apagadas (Configuración › General): aunque el archivo traiga la columna de
    // oferta (plantilla antigua), se ignora y cada producto conserva la que tenía.
    if (!(await ofertasHabilitadas())) delete indice[COL.precioAnterior];
    const col = (nombre: string) => indice[nombre];
    if (!col(COL.nombre) || !col(COL.marca) || !col(COL.categoria) || !col(COL.precioVenta)) {
      return { error: "El archivo no tiene las columnas esperadas. Descarga la plantilla nuevamente." };
    }

    // Columnas de la tienda (plantilla descargada eligiendo tienda). La tienda viene en la
    // hoja oculta: sin ella no se sabe a quién aplicar, así que el archivo se rechaza.
    const conStock = Boolean(col(COL_STOCK.stockMin) || col(COL_STOCK.stockMax) || col(COL_STOCK.ubicacion));
    let local: { id: string; nombre: string } | null = null;
    const paramsActuales = new Map<string, ParametrosStock>();
    if (conStock) {
      const idTienda = celdaTexto(workbook.getWorksheet(HOJA_TIENDA)?.getCell("A1").value);
      if (!idTienda) {
        return {
          error:
            "El archivo trae columnas de stock pero no dice de qué tienda es. Descarga la plantilla eligiendo la tienda y edita esa.",
        };
      }
      local = await prisma.local.findFirst({ where: { id: idTienda, activo: true }, select: { id: true, nombre: true } });
      if (!local) return { error: "La tienda de esta planilla ya no existe o está inactiva. Descárgala de nuevo." };
      if (!validaLocal(session, local.id)) {
        return { error: `Esta planilla es de ${local.nombre}: solo puedes cargar la de tu tienda.` };
      }
      const actuales = await prisma.stockLocal.findMany({
        where: { localId: local.id },
        select: { productoId: true, stockMin: true, stockMax: true, ubicacion: true },
      });
      for (const a of actuales) {
        paramsActuales.set(a.productoId, { stockMin: a.stockMin, stockMax: a.stockMax, ubicacion: a.ubicacion });
      }
    }

    const [categorias, productosExistentes] = await Promise.all([
      prisma.categoria.findMany(),
      prisma.producto.findMany({
        select: {
          id: true,
          sku: true,
          slug: true,
          nombre: true,
          marca: true,
          categoriaId: true,
          tipo: true,
          unidad: true,
          linea: true,
          codigoBarra: true,
          precioCosto: true,
          precioVenta: true,
          precioAnterior: true,
          imagen: true,
          destacado: true,
        },
      }),
    ]);
    const catPorNombre = new Map(categorias.map((c) => [c.nombre.toLowerCase(), c]));
    const porSku = new Map(productosExistentes.map((p) => [p.sku.toUpperCase(), p]));
    const dueñoDeCodigo = new Map(
      productosExistentes.filter((p) => p.codigoBarra).map((p) => [p.codigoBarra as string, p]),
    );
    const slugsUsados = new Set(productosExistentes.map((p) => p.slug));
    const skusUsadosEnArchivo = new Set<string>();
    const codigosUsadosEnArchivo = new Set<string>();
    const contadorPorPrefijo = new Map<string, number>();

    const filas: FilaPreview[] = [];
    const aplicar: FilaAplicar[] = [];
    let nuevos = 0;
    let actualiza = 0;
    let sinCambio = 0;
    let errores = 0;
    let cambiosStock = 0;

    hoja.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;

      // Espacios dobles o al final son típicos de un listado copiado desde otro sistema.
      const nombre = celdaTexto(row.getCell(col(COL.nombre)).value).replace(/\s+/g, " ");
      const marca = celdaTexto(row.getCell(col(COL.marca)).value);
      const categoriaNombre = celdaTexto(row.getCell(col(COL.categoria)).value);
      const precioVenta = celdaPrecio(row.getCell(col(COL.precioVenta)).value);
      const skuRaw = col(COL.sku) ? celdaTexto(row.getCell(col(COL.sku)).value).toUpperCase() : "";
      const precioCostoRaw = col(COL.precioCosto) ? celdaPrecio(row.getCell(col(COL.precioCosto)).value) : 0;
      const precioAnteriorCelda = col(COL.precioAnterior)
        ? celdaPrecio(row.getCell(col(COL.precioAnterior)).value)
        : null;
      const tipoCelda = col(COL.tipo) ? celdaTexto(row.getCell(col(COL.tipo)).value) || null : null;
      const unidadCelda = col(COL.unidad)
        ? celdaTexto(row.getCell(col(COL.unidad)).value).toUpperCase() || null
        : null;
      const lineaCelda = col(COL.linea) ? celdaTexto(row.getCell(col(COL.linea)).value) : "";
      const codigoBarraRaw = col(COL.codigoBarra) ? celdaTexto(row.getCell(col(COL.codigoBarra)).value) : "";
      const imagenRaw = col(COL.imagen) ? celdaTexto(row.getCell(col(COL.imagen)).value) : "";
      const destacadoRaw = col(COL.destacado)
        ? celdaTexto(row.getCell(col(COL.destacado)).value).toLowerCase()
        : "";

      // Fila en blanco (sobrante del rango con desplegables): se ignora en silencio.
      if (!nombre && !marca && !categoriaNombre && precioVenta === null && !skuRaw) return;

      const marcarError = (motivo: string) => {
        errores++;
        filas.push({
          fila: rowNumber,
          sku: skuRaw,
          nombre,
          marca,
          categoria: categoriaNombre,
          precioVenta: precioVenta ?? 0,
          estado: "ERROR",
          motivo,
        });
      };

      if (!nombre || !marca || !categoriaNombre || precioVenta === null || precioVenta <= 0) {
        marcarError("Faltan datos obligatorios (Nombre, Marca, Categoría, Precio venta > 0).");
        return;
      }
      const categoria = catPorNombre.get(categoriaNombre.toLowerCase());
      if (!categoria) {
        marcarError(`La categoría "${categoriaNombre}" no existe. Usa el desplegable de la plantilla.`);
        return;
      }
      if (precioAnteriorCelda !== null && precioAnteriorCelda <= precioVenta) {
        marcarError("El precio anterior (oferta) debe ser mayor al precio de venta.");
        return;
      }
      const imagenRes = normalizarImagenProducto(imagenRaw);
      if (imagenRes.error) {
        marcarError(imagenRes.error);
        return;
      }
      const imagen = imagenRes.valor ?? null;

      // Parámetros de la tienda: vacío = 0 / sin tope / sin ubicación (la planilla viene
      // llena con los valores actuales, así que una celda vacía es intencional).
      let stock: ParametrosStock | undefined;
      if (local) {
        const min = col(COL_STOCK.stockMin) ? celdaEnteroStock(row.getCell(col(COL_STOCK.stockMin)).value) : undefined;
        const max = col(COL_STOCK.stockMax) ? celdaEnteroStock(row.getCell(col(COL_STOCK.stockMax)).value) : undefined;
        if (min === null || max === null) {
          marcarError("Stock mínimo y máximo deben ser números enteros, 0 o mayores.");
          return;
        }
        const ubic = col(COL_STOCK.ubicacion)
          ? celdaTexto(row.getCell(col(COL_STOCK.ubicacion)).value).replace(/\s+/g, " ")
          : "";
        stock = { stockMin: min ?? 0, stockMax: max ?? null, ubicacion: ubic || null };
        const errorStock = validarParametros(stock);
        if (errorStock) {
          marcarError(errorStock);
          return;
        }
      }

      const codigoBarra = codigoBarraRaw || null;
      if (codigoBarra && codigosUsadosEnArchivo.has(codigoBarra)) {
        marcarError(`El código de barra ${codigoBarra} está repetido en el archivo.`);
        return;
      }
      if (skuRaw && skusUsadosEnArchivo.has(skuRaw)) {
        marcarError(`El SKU ${skuRaw} está repetido en el archivo.`);
        return;
      }
      if (codigoBarra) {
        const dueño = dueñoDeCodigo.get(codigoBarra);
        if (dueño && dueño.sku.toUpperCase() !== skuRaw) {
          marcarError(`El código de barra ${codigoBarra} ya está asignado a ${dueño.nombre}.`);
          return;
        }
      }

      let sku = skuRaw;
      if (!sku) {
        const prefijo = marca.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "PRD";
        const base =
          contadorPorPrefijo.get(prefijo) ??
          productosExistentes.filter((p) => p.sku.startsWith(prefijo)).length;
        let n = base + 1;
        let candidato = `${prefijo}-${String(n).padStart(3, "0")}`;
        while (porSku.has(candidato) || skusUsadosEnArchivo.has(candidato)) {
          n++;
          candidato = `${prefijo}-${String(n).padStart(3, "0")}`;
        }
        sku = candidato;
        contadorPorPrefijo.set(prefijo, n);
      }
      skusUsadosEnArchivo.add(sku);
      if (codigoBarra) codigosUsadosEnArchivo.add(codigoBarra);

      const precioCosto = precioCostoRaw ?? 0;
      const existente = porSku.get(sku);
      const esNuevo = !existente;
      // Tipo y Unidad son opcionales: con una plantilla antigua (sin esas columnas)
      // el producto conserva lo que ya tenía en vez de quedar en blanco.
      // Igual con la oferta: sin columna, se conserva la que el producto ya tenía.
      const precioAnteriorRaw = col(COL.precioAnterior)
        ? precioAnteriorCelda
        : (existente?.precioAnterior ?? null);
      const tipo = col(COL.tipo) ? tipoCelda : (existente?.tipo ?? null);
      const unidad = col(COL.unidad) ? unidadCelda : (existente?.unidad ?? null);
      // Línea: sin columna (plantilla antigua) o celda vacía se conserva la del producto;
      // un producto nuevo sin línea nace Automotriz, que es casi todo el catálogo.
      const lineaLeida = lineaDesdeTexto(lineaCelda);
      if (lineaCelda && !lineaLeida) {
        marcarError(`Línea "${lineaCelda}" no válida: usa Automotriz o Decorativa.`);
        return;
      }
      const linea = lineaLeida ?? existente?.linea ?? (esNuevo ? "AUTOMOTRIZ" : null);

      const antesStock: ParametrosStock = (existente && paramsActuales.get(existente.id)) || {
        stockMin: 0,
        stockMax: null,
        ubicacion: null,
      };
      const cambioStock = stock ? describirCambioStock(antesStock, stock) : "";
      if (cambioStock) cambiosStock++;

      let slug = existente?.slug ?? slugify(nombre);
      if (esNuevo && slugsUsados.has(slug)) slug = `${slug}-${sku.toLowerCase()}`;
      slugsUsados.add(slug);

      if (!esNuevo) {
        const sinCambios =
          existente!.nombre === nombre &&
          existente!.marca === marca &&
          existente!.categoriaId === categoria.id &&
          (existente!.tipo ?? null) === tipo &&
          (existente!.unidad ?? null) === unidad &&
          (existente!.linea ?? null) === linea &&
          (existente!.codigoBarra ?? null) === codigoBarra &&
          existente!.precioCosto === precioCosto &&
          existente!.precioVenta === precioVenta &&
          (existente!.precioAnterior ?? null) === precioAnteriorRaw &&
          (existente!.imagen ?? null) === imagen &&
          existente!.destacado === destacado(destacadoRaw);
        if (sinCambios && cambioStock) {
          // El producto queda igual: solo cambian sus parámetros en la tienda.
          actualiza++;
          filas.push({
            fila: rowNumber,
            sku,
            nombre,
            marca,
            categoria: categoriaNombre,
            precioVenta,
            estado: "ACTUALIZA",
            stock: cambioStock,
          });
          aplicar.push({
            sku,
            slug,
            nombre,
            marca,
            categoriaId: categoria.id,
            tipo,
            unidad,
            linea,
            codigoBarra,
            precioVenta,
            precioCosto,
            precioAnterior: precioAnteriorRaw,
            imagen,
            destacado: destacado(destacadoRaw),
            esNuevo: false,
            soloStock: true,
            stock,
          });
          return;
        }
        if (sinCambios) {
          sinCambio++;
          filas.push({
            fila: rowNumber,
            sku,
            nombre,
            marca,
            categoria: categoriaNombre,
            precioVenta,
            estado: "SIN_CAMBIO",
          });
          return;
        }
      }

      if (esNuevo) nuevos++;
      else actualiza++;
      filas.push({
        fila: rowNumber,
        sku,
        nombre,
        marca,
        categoria: categoriaNombre,
        precioVenta,
        estado: esNuevo ? "NUEVO" : "ACTUALIZA",
        ...(cambioStock ? { stock: cambioStock } : {}),
      });
      aplicar.push({
        sku,
        slug,
        nombre,
        marca,
        categoriaId: categoria.id,
        tipo,
        unidad,
        linea,
        codigoBarra,
        precioVenta,
        precioCosto,
        precioAnterior: precioAnteriorRaw,
        imagen,
        destacado: destacado(destacadoRaw),
        esNuevo,
        // Un producto nuevo lleva sus parámetros aunque sean los de siempre: así queda su fila en la tienda.
        ...(stock && (cambioStock || esNuevo) ? { stock } : {}),
      });
    });

    if (filas.length === 0) return { error: "El archivo no tiene filas con datos." };
    if (filas.length > MAX_FILAS_IMPORT) {
      return { error: `Máximo ${MAX_FILAS_IMPORT} filas por importación.` };
    }

    const payload: PayloadImport = { localId: local?.id ?? null, filas: aplicar };
    return {
      filas,
      payload: JSON.stringify(payload),
      ...(local ? { tienda: local.nombre } : {}),
      resumen: { nuevos, actualiza, sinCambio, errores, stock: cambiosStock },
    };
  } catch {
    return { error: "Error al leer el archivo." };
  }
}

function destacado(valor: string): boolean {
  return valor === "sí" || valor === "si" || valor === "s" || valor === "true" || valor === "x";
}

/** Aplica en la BD las filas ya validadas en la vista previa (crea o actualiza por SKU). */
export async function aplicarImportacionProductos(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await exigirEscritura("inventario.productos");

    let payload: PayloadImport;
    try {
      const crudo: unknown = JSON.parse(String(formData.get("filas") ?? "[]"));
      // Formato antiguo (solo la lista de filas): sin tienda.
      payload = Array.isArray(crudo) ? { localId: null, filas: crudo } : (crudo as PayloadImport);
    } catch {
      return { error: "Datos inválidos." };
    }
    const filas = payload?.filas;
    if (!Array.isArray(filas) || filas.length === 0) {
      return { error: "No hay filas para aplicar." };
    }
    if (filas.length > MAX_FILAS_IMPORT) {
      return { error: `Máximo ${MAX_FILAS_IMPORT} filas por importación.` };
    }

    // Los datos vuelven desde el navegador: la tienda y los parámetros se validan de nuevo.
    const conStock = filas.filter((f) => f.stock);
    let local: { id: string; nombre: string } | null = null;
    if (conStock.length > 0) {
      if (!payload.localId) return { error: "Falta la tienda de la planilla. Vuelve a subir el archivo." };
      local = await prisma.local.findFirst({
        where: { id: String(payload.localId), activo: true },
        select: { id: true, nombre: true },
      });
      if (!local) return { error: "La tienda de la planilla ya no existe o está inactiva." };
      if (!validaLocal(session, local.id)) return { error: `No puedes cambiar los parámetros de ${local.nombre}.` };
      for (const f of conStock) {
        const st = f.stock!;
        const p: ParametrosStock = {
          stockMin: Number(st.stockMin),
          stockMax: st.stockMax === null || st.stockMax === undefined ? null : Number(st.stockMax),
          ubicacion: st.ubicacion ? String(st.ubicacion).trim() || null : null,
        };
        const err = validarParametros(p);
        if (err) return { error: `${f.sku}: ${err}` };
        f.stock = p;
      }
    }

    let creados = 0;
    let actualizados = 0;
    let fallidos = 0;
    const productoOk = new Set<string>();

    const deProducto = filas.filter((f) => !f.soloStock);
    for (let i = 0; i < deProducto.length; i += 10) {
      const lote = deProducto.slice(i, i + 10);
      const resultados = await Promise.allSettled(
        lote.map((f) =>
          f.esNuevo
            ? prisma.producto.create({
                data: {
                  sku: f.sku,
                  slug: f.slug,
                  nombre: f.nombre,
                  marca: f.marca,
                  categoriaId: f.categoriaId,
                  tipo: f.tipo ?? null,
                  unidad: f.unidad ?? null,
                  linea: lineaDesdeTexto(f.linea),
                  codigoBarra: f.codigoBarra,
                  precioVenta: f.precioVenta,
                  precioCosto: f.precioCosto,
                  precioAnterior: f.precioAnterior,
                  imagen: f.imagen,
                  destacado: f.destacado,
                },
              })
            : prisma.producto.update({
                where: { sku: f.sku },
                data: {
                  nombre: f.nombre,
                  marca: f.marca,
                  categoriaId: f.categoriaId,
                  tipo: f.tipo ?? null,
                  unidad: f.unidad ?? null,
                  linea: lineaDesdeTexto(f.linea),
                  codigoBarra: f.codigoBarra,
                  precioVenta: f.precioVenta,
                  precioCosto: f.precioCosto,
                  precioAnterior: f.precioAnterior,
                  imagen: f.imagen,
                  destacado: f.destacado,
                },
              }),
        ),
      );
      resultados.forEach((r, idx) => {
        if (r.status === "fulfilled") {
          productoOk.add(lote[idx].sku);
          if (lote[idx].esNuevo) creados++;
          else actualizados++;
        } else {
          fallidos++;
        }
      });
    }

    // Parámetros de la tienda: solo para productos que quedaron bien (un producto nuevo
    // que falló no existe, y no tiene sentido dejarle mínimos).
    let conParametros = 0;
    if (local) {
      const aplicables = conStock.filter((f) => f.soloStock || productoOk.has(f.sku));
      const ids = new Map(
        (
          await prisma.producto.findMany({
            where: { sku: { in: aplicables.map((f) => f.sku) } },
            select: { id: true, sku: true },
          })
        ).map((p) => [p.sku, p.id]),
      );
      for (let i = 0; i < aplicables.length; i += 10) {
        const lote = aplicables.slice(i, i + 10);
        const resultados = await Promise.allSettled(
          lote.map((f) => {
            const productoId = ids.get(f.sku);
            if (!productoId) return Promise.reject(new Error("sin producto"));
            const { stockMin, stockMax, ubicacion } = f.stock!;
            return prisma.stockLocal.upsert({
              where: { productoId_localId: { productoId, localId: local!.id } },
              update: { stockMin, stockMax, ubicacion },
              create: { productoId, localId: local!.id, cantidad: 0, stockMin, stockMax, ubicacion },
            });
          }),
        );
        resultados.forEach((r) => {
          if (r.status === "fulfilled") conParametros++;
          else fallidos++;
        });
      }
    }

    revalidatePath("/dashboard/inventario");
    revalidatePath("/dashboard/precios");
    revalidatePath("/dashboard/pos");
    revalidatePath("/");

    const partes = [
      `${creados} producto${creados === 1 ? "" : "s"} creado${creados === 1 ? "" : "s"}`,
      `${actualizados} actualizado${actualizados === 1 ? "" : "s"}`,
      ...(local ? [`${conParametros} con mínimo/máximo/ubicación en ${local.nombre}`] : []),
      ...(fallidos > 0 ? [`${fallidos} con error`] : []),
    ];
    return { ok: `${partes.join(" · ")}.` };
  } catch {
    return { error: "Error al aplicar la importación." };
  }
}
