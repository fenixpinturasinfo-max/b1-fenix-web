/**
 * Líneas de la tienda web. Se asignan por producto (`Producto.linea`) y ordenan la
 * sección "¿Qué vas a pintar?" y los banners de tipo Línea.
 */
export const LINEAS = ["AUTOMOTRIZ", "DECORATIVA"] as const;
export type Linea = (typeof LINEAS)[number];

export const LINEA_INFO: Record<Linea, { nombre: string; slug: string; bajada: string }> = {
  AUTOMOTRIZ: {
    nombre: "Pintura Automotriz",
    slug: "automotriz",
    bajada: "Bases, lacas, primers y todo lo que el taller necesita",
  },
  DECORATIVA: {
    nombre: "Pintura Decorativa",
    slug: "decorativa",
    bajada: "Esmaltes, látex y barnices para tu casa o negocio",
  },
};

/** Lee la línea de un formulario o de una celda Excel ("Automotriz", "decorativa"…). */
export function lineaDesdeTexto(v: unknown): Linea | null {
  const t = String(v ?? "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  if (t.startsWith("AUTO")) return "AUTOMOTRIZ";
  if (t.startsWith("DECO")) return "DECORATIVA";
  return null;
}

/** Para la URL pública (`?linea=decorativa`). */
export function lineaDesdeSlug(slug: string | null | undefined): Linea | null {
  return LINEAS.find((l) => LINEA_INFO[l].slug === slug) ?? null;
}
