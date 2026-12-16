import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { formatCLP } from "@/lib/format";
import { enviarCorreo } from "@/lib/email";
import { confirmarPagoWebpay, pagoAutorizado } from "@/lib/webpay";

/**
 * Retorno de Webpay: confirmación del pago y anulación por abandono.
 *
 * Vive fuera de `actions.ts` a propósito. Todo lo que exporta un archivo "use server"
 * queda publicado como Server Action que cualquiera puede invocar desde internet; estas
 * funciones solo las llama la ruta /checkout/retorno, así que no deben ser endpoints.
 */

export const folioWeb = (n: number) => `WEB-${String(n).padStart(6, "0")}`;

export interface ResultadoRetorno {
  ok: boolean;
  pedidoId?: string;
  motivo?: "rechazado" | "abandono" | "desconocido";
}

/**
 * Confirma el pago cuando Webpay devuelve al comprador.
 *
 * Con el pago AUTORIZADO: el pedido pasa a PAGADO y **recién ahí** el stock sale del
 * local, con movimientos SALIDA_VENTA. El UPDATE condicionado a PENDIENTE_PAGO hace la
 * confirmación idempotente: un refresh del retorno no descuenta dos veces.
 *
 * El stock se descuenta sin tope: se verificó al iniciar el pago, y si en la ventana en
 * que el comprador estaba en Webpay el mesón vendió la última unidad, la plata ya está
 * cobrada — el inventario debe reflejar la deuda (queda negativo y la tienda lo
 * resuelve al preparar), no esconderla rechazando un pago exitoso.
 */
export async function confirmarRetornoWebpay(token: string): Promise<ResultadoRetorno> {
  try {
    const pedido = await prisma.pedidoOnline.findUnique({
      where: { tbkToken: token },
      include: {
        lineas: { include: { producto: { select: { nombre: true } } } },
        local: { select: { id: true, nombre: true, direccion: true, comuna: true } },
      },
    });
    if (!pedido) return { ok: false, motivo: "desconocido" };
    // Idempotencia: el comprador refrescó la página de retorno.
    if (pedido.estado === "PAGADO" || pedido.estado === "DESPACHADO" || pedido.estado === "ENTREGADO") {
      return { ok: true, pedidoId: pedido.id };
    }
    if (pedido.estado !== "PENDIENTE_PAGO") return { ok: false, motivo: "rechazado" };

    const commit = await confirmarPagoWebpay(token);

    if (!pagoAutorizado(commit)) {
      await prisma.pedidoOnline.updateMany({
        where: { id: pedido.id, estado: "PENDIENTE_PAGO" },
        data: {
          estado: "ANULADO",
          nota: `Pago no autorizado por Webpay (código ${commit.response_code ?? "?"})`,
        },
      });
      return { ok: false, pedidoId: pedido.id, motivo: "rechazado" };
    }

    const folio = folioWeb(pedido.correlativo);
    const sistemaId = await usuarioSistema();

    await prisma.$transaction(
      async (tx) => {
        const confirmado = await tx.pedidoOnline.updateMany({
          where: { id: pedido.id, estado: "PENDIENTE_PAGO" },
          data: {
            estado: "PAGADO",
            pagadoEn: new Date(),
            tbkAutorizacion: commit.authorization_code ?? null,
            tbkTarjeta: commit.card_detail?.card_number?.slice(-4) ?? null,
          },
        });
        // Otro retorno simultáneo ya lo confirmó: no descontar de nuevo.
        if (confirmado.count !== 1) return;

        for (const l of pedido.lineas) {
          await tx.stockLocal.upsert({
            where: {
              productoId_localId: { productoId: l.productoId, localId: pedido.localId },
            },
            update: { cantidad: { decrement: l.cantidad } },
            create: { productoId: l.productoId, localId: pedido.localId, cantidad: -l.cantidad },
          });
        }
        await tx.movimientoInventario.createMany({
          data: pedido.lineas.map((l) => ({
            tipo: "SALIDA_VENTA" as const,
            productoId: l.productoId,
            localId: pedido.localId,
            cantidad: -l.cantidad,
            // El movimiento exige un usuario y la web no tiene cajero: se atribuye al
            // administrador del sistema; la trazabilidad real es `pedidoOnlineId` + nota.
            usuarioId: sistemaId,
            pedidoOnlineId: pedido.id,
            nota: `${folio} · venta web`,
          })),
        });
      },
      { timeout: 30_000, maxWait: 10_000 },
    );

    revalidatePath("/dashboard/ventas/online");
    revalidatePath("/dashboard/inventario");

    // Comprobante al comprador: si el correo falla, el pago no se ve afectado.
    try {
      await enviarCorreo({
        para: pedido.email,
        asunto: `Compra ${folio} confirmada · Pinturas Fenix`,
        html: correoComprobante(pedido, folio),
      });
    } catch {
      /* mejor esfuerzo */
    }

    return { ok: true, pedidoId: pedido.id };
  } catch (e) {
    console.error("[confirmarRetornoWebpay] fallo inesperado:", e);
    return { ok: false, motivo: "desconocido" };
  }
}

/**
 * Usuario al que se atribuyen los movimientos de la venta web (no hay cajero).
 * Se usa el administrador activo más antiguo: existe siempre (alguien configuró el
 * sistema) y deja claro en el historial que fue una operación del sistema.
 */
async function usuarioSistema(): Promise<string> {
  const admin = await prisma.usuario.findFirst({
    where: { rol: "ADMINISTRADOR", activo: true },
    orderBy: { creadoEn: "asc" },
    select: { id: true },
  });
  if (!admin) throw new Error("Sin usuario administrador para atribuir la venta web.");
  return admin.id;
}

/** El comprador cerró o abandonó Webpay: el pedido se anula, nada se movió. */
export async function anularPorAbandono(tbkToken: string): Promise<void> {
  try {
    await prisma.pedidoOnline.updateMany({
      where: { tbkToken, estado: "PENDIENTE_PAGO" },
      data: { estado: "ANULADO", nota: "Pago abandonado en Webpay" },
    });
  } catch (e) {
    console.error("[anularPorAbandono] fallo inesperado:", e);
  }
}

// ─────────────── Comprobante por correo ───────────────

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function correoComprobante(
  pedido: {
    nombre: string;
    tipoEntrega: string;
    direccion: string | null;
    comuna: string | null;
    courier: string | null;
    montoProductos: number;
    montoEnvio: number;
    total: number;
    lineas: { cantidad: number; precioUnitario: number; subtotal: number; producto: { nombre: string } }[];
    local: { nombre: string; direccion: string; comuna: string };
  },
  folio: string,
): string {
  const filas = pedido.lineas
    .map(
      (l) => `<tr>
        <td style="padding:6px 0;border-top:1px solid #eee;">${l.cantidad} × ${escaparHtml(l.producto.nombre)}</td>
        <td style="padding:6px 0;border-top:1px solid #eee;text-align:right;"><b>${formatCLP(l.subtotal)}</b></td>
      </tr>`,
    )
    .join("");

  const entrega =
    pedido.tipoEntrega === "RETIRO"
      ? `Retiro en tienda: <b>${escaparHtml(pedido.local.nombre)}</b>, ${escaparHtml(pedido.local.direccion)}, ${escaparHtml(pedido.local.comuna)}. Te avisaremos cuando esté listo.`
      : pedido.tipoEntrega === "DESPACHO_ANILLO"
        ? `Despacho a domicilio: ${escaparHtml(pedido.direccion ?? "")}, ${escaparHtml(pedido.comuna ?? "")}.`
        : `Envío por ${escaparHtml(pedido.courier ?? "courier")} <b>por pagar al recibir</b> a: ${escaparHtml(pedido.direccion ?? "")}, ${escaparHtml(pedido.comuna ?? "")}.`;

  return `
    <div style="font-family:Arial,sans-serif;max-width:440px;margin:0 auto;color:#101828;">
      <div style="text-align:center;padding:16px 0;">
        <h2 style="margin:0;">PINTURAS FENIX</h2>
        <p style="margin:4px 0;color:#555;">Compra confirmada</p>
        <p style="margin:4px 0;font-size:24px;font-weight:bold;font-family:monospace;">${folio}</p>
      </div>
      <p style="font-size:14px;">Hola ${escaparHtml(pedido.nombre)}, ¡gracias por tu compra! Tu pago fue aprobado por Webpay.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">${filas}</table>
      <div style="border-top:1px dashed #ccc;margin-top:12px;padding-top:10px;font-size:14px;">
        <p style="margin:4px 0;color:#555;">Productos <span style="float:right;">${formatCLP(pedido.montoProductos)}</span></p>
        <p style="margin:4px 0;color:#555;">Envío <span style="float:right;">${pedido.montoEnvio > 0 ? formatCLP(pedido.montoEnvio) : pedido.tipoEntrega === "DESPACHO_COURIER" ? "por pagar al courier" : "gratis"}</span></p>
        <p style="margin:6px 0;font-size:18px;font-weight:bold;">TOTAL PAGADO <span style="float:right;">${formatCLP(pedido.total)}</span></p>
      </div>
      <p style="font-size:13px;color:#555;margin-top:14px;">${entrega}</p>
      <p style="text-align:center;color:#aaa;font-size:12px;margin-top:24px;">
        ¿Dudas? Responde este correo o escríbenos por WhatsApp · Instagram @pinturas.fenix
      </p>
    </div>`;
}
