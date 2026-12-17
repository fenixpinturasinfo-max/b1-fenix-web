import { formatCLP } from "./format";
import { WHATSAPP_NUMBER } from "@/features/stores/data/locations";

interface OrderLine {
  nombre: string;
  qty: number;
  subtotal: number;
}

export function buildOrderUrl(lines: OrderLine[], localNombre: string, total: number): string {
  const items = lines
    .map((l) => `• ${l.qty}x ${l.nombre} — ${formatCLP(l.subtotal)}`)
    .join("\n");
  const msg = `¡Hola Pinturas Fenix! Quiero hacer un pedido para retiro en *${localNombre}*:\n\n${items}\n\n*Total: ${formatCLP(total)}*`;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
}

export function buildQuoteUrl(): string {
  const msg = "¡Hola Pinturas Fenix! Quiero cotizar un producto.";
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
}

export function buildAdvisoryUrl(): string {
  const msg = "¡Hola Pinturas Fenix! Necesito asesoría para elegir un producto.";
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
}

/** Consulta dirigida a un local: el equipo sabe de inmediato a qué tienda va la pregunta. */
export function buildLocalUrl(localNombre: string): string {
  const msg = `¡Hola Pinturas Fenix! Tengo una consulta para el local *${localNombre}*.`;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
}

/** Igualación de color: pide de entrada lo que el local necesita para preparar la pintura. */
export function buildColorUrl(): string {
  const msg =
    "¡Hola Pinturas Fenix! Quiero cotizar una pintura igualada.\nMarca y modelo del auto: \nAño: \nCódigo de color (si lo tengo): ";
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
}
