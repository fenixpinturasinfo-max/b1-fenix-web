import { esLinkCarpetaDrive, idDriveDesdeUrl } from "./imagen-producto";

/**
 * Videos de fondo de los banners. Sin dependencias de servidor: lo usan la Server Action
 * que guarda, la consulta de la portada y el formulario (vista previa).
 */

/** Tope de peso: más que esto hace lenta la portada en un celular con 4G. */
export const VIDEO_MAX_MB = 25;
export const VIDEO_MAX_BYTES = VIDEO_MAX_MB * 1024 * 1024;
/** Tope de duración: el banner dura lo que el video, y más de esto aburre la rotación. */
export const VIDEO_MAX_SEG = 30;
/** Rango de tiempo en pantalla de un banner con video (ms). */
export const VIDEO_MIN_MS = 8_000;
export const VIDEO_MAX_MS = 20_000;
export const TIPOS_VIDEO = ["video/mp4", "video/webm"] as const;

/**
 * URL para `<video src>`. Un link de Drive (`/file/d/<ID>/view`) es la página del visor,
 * no el archivo: se cambia por la descarga directa del contenido. Cualquier otro valor
 * (https://…/promo.mp4 o /videos/promo.mp4) se usa tal cual.
 */
export function urlVideoReproducible(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const id = idDriveDesdeUrl(valor);
  return id ? `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download` : valor;
}

/** Valida lo que se pega en el campo Video. `{ valor: null }` = sin video. */
export function normalizarVideo(raw: string): { valor: string | null; error?: undefined } | { valor?: undefined; error: string } {
  const v = raw.trim();
  if (!v) return { valor: null };
  if (esLinkCarpetaDrive(v)) {
    return { error: "Ese es el link de la carpeta Videos. Abre el video en Drive → Compartir → Copiar enlace, y pega ese." };
  }
  const id = idDriveDesdeUrl(v);
  if (id) return { valor: `https://drive.google.com/file/d/${id}/view` };
  if (/^\/[\w\-./]+\.(mp4|webm)$/i.test(v)) return { valor: v };
  try {
    const u = new URL(v);
    if (u.protocol === "https:" && /\.(mp4|webm)$/i.test(u.pathname)) return { valor: v };
  } catch {
    /* sigue abajo */
  }
  return { error: "El video debe ser un link de Google Drive o una dirección https que termine en .mp4." };
}

/** Tiempo en pantalla de un banner según su video (el video corre en bucle mientras tanto). */
export function msBannerConVideo(duracionSeg: number): number {
  if (!Number.isFinite(duracionSeg) || duracionSeg <= 0) return VIDEO_MIN_MS;
  return Math.min(VIDEO_MAX_MS, Math.max(VIDEO_MIN_MS, Math.round(duracionSeg * 1000)));
}
