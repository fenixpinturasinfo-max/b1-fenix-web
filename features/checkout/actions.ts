"use server";

import { faltaRazonSocial } from "@/lib/razon-social";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { esRolGlobal } from "@/lib/auth/permissions";
import { exigirEscritura } from "@/lib/auth/guards";
import { catalogoWebPublicado } from "@/lib/configuracion";
import {
  calcularEnvio,
  tipoDespachoPara,
  COURIERS,
  type TipoEntregaWeb,
} from "@/lib/envio";
import {
  crearPagoWebpay,
  urlSitio,
} from "@/lib/webpay";
import { excedeLimite, ipCliente, registrarIntento } from "@/lib/limite";
import { folioWeb } from "./retorno";

/**
 * Checkout de la tienda web con Webpay Plus.
 *
 * El flujo tiene dos mitades y una invariante:
 *  1. `iniciarPagoWebpay` congela el pedido (productos, precios, envío) con los valores
 *     REALES de la base —nunca los del navegador—, verifica stock y crea la transacción
 *     en Transbank. El comprador se va a Webpay.
 *  2. Webpay devuelve al comprador a /checkout/retorno, que llama a
 *     `confirmarRetornoWebpay`: recién con el pago AUTORIZADO el stock sale del local
 *     (movimientos SALIDA_VENTA) y el pedido queda PAGADO.
 *
 * La invariante: **la plata y el stock se mueven juntos, en el commit.** Antes de eso el
 * pedido es solo una intención (PENDIENTE_PAGO) que se anula sola si el pago no llega.
 */


/** El slug histórico del catálogo público ("san-bernardo") a partir del código del Local. */
const CODIGO_A_SLUG: Record<string, string> = { SB: "san-bernardo", BU: "buin" };
const slugDeLocal = (codigo: string) => CODIGO_A_SLUG[codigo] ?? codigo.toLowerCase();

const MAX_ITEMS = 50;
const MAX_QTY = 99;

export interface PagoState {
  error?: string;
  /** URL de Webpay y token: el navegador arma un POST con token_ws y se va a pagar. */
  url?: string;
  token?: string;
}

interface ItemForm {
  sku: string;
  qty: number;
}

export async function iniciarPagoWebpay(
  _prev: PagoState,
  formData: FormData,
): Promise<PagoState> {
  let pedidoId: string | null = null;
  try {
    // Catálogo oculto (Configuración › General): no se inician compras nuevas, aunque el
    // formulario haya quedado abierto en un navegador. Los pagos ya iniciados sí terminan
    // su curso en `confirmarRetornoWebpay`.
    if (!(await catalogoWebPublicado())) {
      return { error: "La compra en línea está en pausa mientras actualizamos el catálogo. Escríbenos por WhatsApp y te cotizamos." };
    }

    // Sin sesión: compra el público. Toda la validación es contra la base.
    const nombre = String(formData.get("nombre") ?? "").trim().slice(0, 80);
    const email = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 120);
    const telefono = String(formData.get("telefono") ?? "").trim().slice(0, 30);
    const tipoForm = String(formData.get("tipoEntrega") ?? "");
    const localSlug = String(formData.get("localSlug") ?? "");
    const direccion = String(formData.get("direccion") ?? "").trim().slice(0, 160) || null;
    const comuna = String(formData.get("comuna") ?? "").trim().slice(0, 60) || null;
    const courierForm = String(formData.get("courier") ?? "");

    let items: ItemForm[];
    try {
      items = JSON.parse(String(formData.get("items") ?? "[]"));
    } catch {
      return { error: "Carro inválido. Recarga la página." };
    }

    if (!nombre || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !telefono) {
      return { error: "Completa tu nombre, correo y teléfono." };
    }
    if (!Array.isArray(items) || items.length === 0) return { error: "El carro está vacío." };
    if (items.length > MAX_ITEMS) return { error: `Máximo ${MAX_ITEMS} productos por compra.` };
    for (const i of items) {
      i.qty = Math.trunc(Number(i.qty));
      if (!i.sku || !Number.isFinite(i.qty) || i.qty <= 0 || i.qty > MAX_QTY) {
        return { error: "Hay cantidades inválidas en el carro." };
      }
    }

    // ── Entrega ──
    // El tipo NO se confía del formulario: retiro es retiro, y en despacho la comuna
    // decide si es anillo (tarifa fija) o courier (por pagar).
    if (tipoForm !== "RETIRO" && tipoForm !== "DESPACHO") {
      return { error: "Elige retiro en tienda o despacho a domicilio." };
    }
    let tipoEntrega: TipoEntregaWeb;
    let courier: string | null = null;
    if (tipoForm === "RETIRO") {
      tipoEntrega = "RETIRO";
    } else {
      if (!direccion || !comuna) return { error: "Completa la dirección y comuna de despacho." };
      tipoEntrega = tipoDespachoPara(comuna);
      if (tipoEntrega === "DESPACHO_COURIER") {
        if (!(COURIERS as readonly string[]).includes(courierForm)) {
          return { error: "Elige el courier para tu envío por pagar." };
        }
        courier = courierForm;
      }
    }
    const envio = calcularEnvio(tipoEntrega, comuna);

    // ── Local que entrega ──
    // Retiro: el que eligió el cliente. Despacho: la casa matriz (o el primer local
    // activo), que es donde se preparan los envíos.
    const locales = await prisma.local.findMany({ where: { activo: true } });
    const local =
      tipoEntrega === "RETIRO"
        ? locales.find((l) => slugDeLocal(l.codigo) === localSlug)
        : (locales.find((l) => l.esMatriz) ?? locales[0]);
    if (!local) return { error: "Selecciona el local de retiro." };

    // La tienda que entrega debe tener razón social asignada (lib/razon-social.ts). Al
    // público no se le habla de configuración interna: se le ofrece el otro camino.
    if (await faltaRazonSocial(local.id)) {
      return { error: "Por ahora no podemos tomar pedidos en línea para esta tienda. Escríbenos por WhatsApp y coordinamos tu compra." };
    }

    // ── Productos y precios reales ──
    const skus = items.map((i) => i.sku);
    const productos = await prisma.producto.findMany({
      where: { sku: { in: skus }, activo: true },
      select: { id: true, sku: true, nombre: true, precioVenta: true, precioCosto: true },
    });
    if (productos.length !== new Set(skus).size) {
      return { error: "Hay productos que ya no están disponibles. Revisa tu carro." };
    }
    const porSku = new Map(productos.map((p) => [p.sku, p]));

    // ── Stock disponible en el local que entrega ──
    const stocks = await prisma.stockLocal.findMany({
      where: { localId: local.id, productoId: { in: productos.map((p) => p.id) } },
      select: { productoId: true, cantidad: true },
    });
    const stockDe = new Map(stocks.map((s) => [s.productoId, s.cantidad]));
    const faltantes = items
      .filter((i) => (stockDe.get(porSku.get(i.sku)!.id) ?? 0) < i.qty)
      .map((i) => {
        const p = porSku.get(i.sku)!;
        return `${p.nombre} (quedan ${stockDe.get(p.id) ?? 0})`;
      });
    if (faltantes.length > 0) {
      return {
        error: `Sin stock suficiente en ${local.nombre}: ${faltantes.join(" · ")}. Ajusta las cantidades${tipoEntrega === "RETIRO" ? " o elige otro local" : ""}.`,
      };
    }

    const montoProductos = items.reduce(
      (n, i) => n + porSku.get(i.sku)!.precioVenta * i.qty,
      0,
    );
    const total = montoProductos + envio.monto;

    // ── Freno al abuso ──
    // El checkout es público: sin esto, un script crea miles de pedidos y transacciones
    // en Transbank. Holgado para un cliente real que reintenta un pago rechazado.
    const claveIp = `checkout-ip:${await ipCliente()}`;
    const claveEmail = `checkout-email:${email}`;
    if ((await excedeLimite(claveIp, 15, 30)) || (await excedeLimite(claveEmail, 8, 30))) {
      return { error: "Hiciste muchos intentos de pago seguidos. Espera unos minutos o escríbenos por WhatsApp." };
    }
    await registrarIntento(claveIp, claveEmail);

    // ── Pedido congelado + transacción Webpay ──
    const pedido = await prisma.$transaction(async (tx) => {
      const max = await tx.pedidoOnline.aggregate({ _max: { correlativo: true } });
      return tx.pedidoOnline.create({
        data: {
          correlativo: (max._max.correlativo ?? 0) + 1,
          tipoEntrega,
          nombre,
          email,
          telefono,
          localId: local.id,
          direccion,
          comuna,
          courier,
          montoProductos,
          montoEnvio: envio.monto,
          total,
          lineas: {
            create: items.map((i) => {
              const p = porSku.get(i.sku)!;
              return {
                productoId: p.id,
                cantidad: i.qty,
                precioUnitario: p.precioVenta,
                costoUnitario: p.precioCosto,
                subtotal: p.precioVenta * i.qty,
              };
            }),
          },
        },
        select: { id: true, correlativo: true },
      });
    });
    pedidoId = pedido.id;

    const webpay = await crearPagoWebpay({
      buyOrder: folioWeb(pedido.correlativo),
      sessionId: pedido.id,
      monto: total,
      returnUrl: `${urlSitio()}/checkout/retorno`,
    });

    await prisma.pedidoOnline.update({
      where: { id: pedido.id },
      data: { tbkToken: webpay.token },
    });

    return { url: webpay.url, token: webpay.token };
  } catch (e) {
    console.error("[iniciarPagoWebpay] fallo inesperado:", e);
    // El pedido sin token nunca va a pagarse: se anula para que no ensucie la bandeja.
    if (pedidoId) {
      await prisma.pedidoOnline
        .updateMany({
          where: { id: pedidoId, estado: "PENDIENTE_PAGO" },
          data: { estado: "ANULADO", nota: "No se pudo iniciar el pago en Webpay" },
        })
        .catch(() => {});
    }
    return { error: "No pudimos conectar con Webpay. Intenta de nuevo en un momento." };
  }
}

// ─────────────── Gestión interna (dashboard) ───────────────

export interface ActionState {
  error?: string;
  ok?: string;
}

/** PAGADO → DESPACHADO → ENTREGADO. Retiro en tienda salta directo a ENTREGADO. */
export async function avanzarPedidoOnline(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await exigirEscritura("ventas.online");
    const pedidoId = String(formData.get("pedidoId") ?? "");
    const accion = String(formData.get("accion") ?? "");

    const pedido = await prisma.pedidoOnline.findUnique({
      where: { id: pedidoId },
      select: { id: true, estado: true, localId: true, correlativo: true },
    });
    if (!pedido) return { error: "Pedido no encontrado." };
    if (!esRolGlobal(session.rol) && session.localId !== pedido.localId) {
      return { error: "Este pedido lo entrega otro local." };
    }

    if (accion === "DESPACHAR") {
      const r = await prisma.pedidoOnline.updateMany({
        where: { id: pedido.id, estado: "PAGADO" },
        data: { estado: "DESPACHADO", despachadoEn: new Date() },
      });
      if (r.count !== 1) return { error: "El pedido cambió de estado. Recarga la página." };
    } else if (accion === "ENTREGAR") {
      const r = await prisma.pedidoOnline.updateMany({
        where: { id: pedido.id, estado: { in: ["PAGADO", "DESPACHADO"] } },
        data: { estado: "ENTREGADO", entregadoEn: new Date() },
      });
      if (r.count !== 1) return { error: "El pedido cambió de estado. Recarga la página." };
    } else {
      return { error: "Acción inválida." };
    }

    revalidatePath("/dashboard/ventas/online");
    return { ok: `${folioWeb(pedido.correlativo)} actualizado.` };
  } catch (e) {
    console.error("[avanzarPedidoOnline] fallo inesperado:", e);
    return { error: "No se pudo actualizar el pedido." };
  }
}
