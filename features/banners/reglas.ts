import { WHATSAPP_NUMBER } from "@/features/stores/data/locations";

/**
 * Reglas de los banners de la tienda, sin dependencias de servidor: las usan la Server
 * Action que guarda, la consulta pública y la pantalla de administración.
 */

export type TipoBanner = "LINEA" | "PRODUCTO" | "PROMOCION";
export type EstadoBanner = "EN_VIVO" | "PROGRAMADO" | "VENCIDO" | "INACTIVO";

export const TIPO_INFO: Record<TipoBanner, { nombre: string; ayuda: string }> = {
  LINEA: {
    nombre: "Línea",
    ayuda: "Presenta Pintura Automotriz o Decorativa y lleva a sus productos.",
  },
  PRODUCTO: {
    nombre: "Artículo",
    ayuda: "Destaca un producto. El precio y la foto se leen en vivo del catálogo.",
  },
  PROMOCION: {
    nombre: "Promoción",
    ayuda: "Campaña libre: tú defines el texto, la imagen y a dónde lleva el botón.",
  },
};

export const ESTADO_INFO: Record<EstadoBanner, { nombre: string; tono: "ok" | "info" | "neutro" | "atencion" }> = {
  EN_VIVO: { nombre: "En vivo", tono: "ok" },
  PROGRAMADO: { nombre: "Programado", tono: "info" },
  VENCIDO: { nombre: "Vencido", tono: "atencion" },
  INACTIVO: { nombre: "Inactivo", tono: "neutro" },
};

/** Largo máximo de cada texto: lo que cabe en el banner en un celular sin cortarse. */
export const LARGO = { etiqueta: 20, titulo: 60, bajada: 120, ctaTexto: 24 } as const;

/** Sobre este número de banners en vivo la rotación se vuelve ruido: se avisa, no se bloquea. */
export const MAX_RECOMENDADO_EN_VIVO = 6;

export function estadoBanner(
  b: { activo: boolean; desde: Date | null; hasta: Date | null },
  ahora: Date = new Date(),
): EstadoBanner {
  if (!b.activo) return "INACTIVO";
  if (b.hasta && b.hasta.getTime() <= ahora.getTime()) return "VENCIDO";
  if (b.desde && b.desde.getTime() > ahora.getTime()) return "PROGRAMADO";
  return "EN_VIVO";
}

/**
 * Destino permitido para el botón de una promoción: una página del propio sitio
 * (`/…` o `#…`) o el WhatsApp de Fenix. Nada externo: un link pegado por error no debe
 * sacar al cliente de la tienda, ni servir para mandarlo a un sitio ajeno.
 */
export function destinoValido(url: string): boolean {
  const u = url.trim();
  if (!u) return false;
  if (u.startsWith("#")) return /^#[\w-]+$/.test(u);
  if (u.startsWith("/")) return !u.startsWith("//") && !u.includes("\\") && /^\/[\w\-./?=&#%]*$/.test(u);
  return u.startsWith(`https://wa.me/${WHATSAPP_NUMBER}`);
}
