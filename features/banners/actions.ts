"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { exigirEscritura } from "@/lib/auth/guards";
import {
  esSesionDrive,
  iniciarSubidaReanudable,
  publicarArchivoDeCarpeta,
  subirImagenADrive,
  subirTrozo,
} from "@/lib/drive";
import { normalizarVideo, TIPOS_VIDEO, VIDEO_MAX_BYTES, VIDEO_MAX_MB } from "@/lib/video-banner";
import { normalizarImagenProducto } from "@/lib/imagen-producto";
import { instanteSantiago } from "@/lib/fechas";
import { lineaDesdeTexto } from "@/lib/linea";
import { destinoValido, LARGO, type TipoBanner } from "./reglas";

/**
 * Banners del carrusel principal de la tienda.
 *
 * Todo pasa por `config.banners` (Administrador siempre; Gerente de fábrica). Cada cambio
 * revalida la portada: el banner aparece o desaparece en la siguiente visita, sin esperar
 * los 5 minutos del ISR de la landing.
 */

const SECCION = "config.banners";
const TIPOS: TipoBanner[] = ["LINEA", "PRODUCTO", "PROMOCION"];

export interface ActionState {
  error?: string;
  ok?: string;
}

function refrescar() {
  revalidatePath("/"); // la portada (ISR)
  revalidatePath("/dashboard/configuracion/banners");
}

const texto = (fd: FormData, k: string, max: number) =>
  String(fd.get(k) ?? "").trim().slice(0, max) || null;

/** "2026-12-24" → inicio de ese día en Chile; con `finDelDia`, el inicio del día siguiente. */
function fechaChile(raw: string, finDelDia = false): Date | null | "invalida" {
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return "invalida";
  const [y, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return instanteSantiago(y, mes, finDelDia ? d + 1 : d);
}

function sinImagen(video: string | null) {
  return video
    ? "Sube también la imagen de respaldo: se ve mientras carga el video y cuando no se puede reproducir."
    : "Sube la imagen de escritorio: sin ella el banner no se puede mostrar.";
}

/** Crea o edita un banner (con `id`, edita). */
export async function guardarBanner(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const session = await exigirEscritura(SECCION);

    const id = String(formData.get("id") ?? "") || null;
    const tipo = String(formData.get("tipo") ?? "") as TipoBanner;
    if (!TIPOS.includes(tipo)) return { error: "Elige el tipo de banner." };

    const etiqueta = texto(formData, "etiqueta", LARGO.etiqueta);
    const titulo = texto(formData, "titulo", LARGO.titulo);
    const bajada = texto(formData, "bajada", LARGO.bajada);
    const activo = formData.get("activo") === "on";

    const img = normalizarImagenProducto(String(formData.get("imagen") ?? ""));
    if (img.error) return { error: `Imagen de escritorio: ${img.error}` };
    const imgMovil = normalizarImagenProducto(String(formData.get("imagenMovil") ?? ""));
    if (imgMovil.error) return { error: `Imagen móvil: ${imgMovil.error}` };
    const imagen = img.valor ?? null;
    const imagenMovil = imgMovil.valor ?? null;
    const vid = normalizarVideo(String(formData.get("video") ?? ""));
    if (vid.error) return { error: `Video: ${vid.error}` };
    // El banner de artículo muestra la foto del envase: un video de fondo no calza ahí.
    const video = tipo === "PRODUCTO" ? null : (vid.valor ?? null);

    const desde = fechaChile(String(formData.get("desde") ?? ""));
    const hasta = fechaChile(String(formData.get("hasta") ?? ""), true);
    if (desde === "invalida" || hasta === "invalida") return { error: "Revisa las fechas de publicación." };
    if (desde && hasta && hasta.getTime() <= desde.getTime()) {
      return { error: "“Hasta” es antes que “Desde”: revisa las fechas." };
    }

    // Lo propio de cada tipo. Lo que no corresponde al tipo se guarda vacío, para que un
    // banner que cambió de tipo no arrastre datos viejos que nadie ve en el formulario.
    let linea: "AUTOMOTRIZ" | "DECORATIVA" | null = null;
    let productoId: string | null = null;
    let ctaTexto: string | null = null;
    let ctaUrl: string | null = null;

    if (tipo === "LINEA") {
      linea = lineaDesdeTexto(formData.get("linea"));
      if (!linea) return { error: "Elige la línea que presenta el banner." };
      if (!titulo) return { error: "Escribe el título del banner." };
      if (!imagen) return { error: sinImagen(video) };
    } else if (tipo === "PRODUCTO") {
      productoId = String(formData.get("productoId") ?? "") || null;
      if (!productoId) return { error: "Busca y elige el producto que quieres destacar." };
      const producto = await prisma.producto.findUnique({
        where: { id: productoId },
        select: { activo: true, imagen: true, nombre: true },
      });
      if (!producto) return { error: "Ese producto ya no existe." };
      if (!producto.activo) return { error: `${producto.nombre} está inactivo: no se mostraría en la tienda.` };
      if (!imagen && !producto.imagen) {
        return { error: "El producto no tiene foto: sube una imagen para el banner." };
      }
    } else {
      if (!titulo) return { error: "Escribe el título del banner." };
      if (!imagen) return { error: sinImagen(video) };
      ctaTexto = texto(formData, "ctaTexto", LARGO.ctaTexto);
      ctaUrl = String(formData.get("ctaUrl") ?? "").trim() || null;
      if (ctaUrl && !destinoValido(ctaUrl)) {
        return {
          error: "El botón solo puede llevar a una página de la tienda (/… o #…) o al WhatsApp de Fenix.",
        };
      }
      if (ctaUrl && !ctaTexto) return { error: "Escribe el texto del botón." };
      if (ctaTexto && !ctaUrl) return { error: "Indica a dónde lleva el botón." };
    }

    const datos = {
      tipo,
      etiqueta,
      titulo,
      bajada,
      imagen,
      imagenMovil,
      video,
      linea,
      productoId,
      ctaTexto,
      ctaUrl,
      activo,
      desde,
      hasta,
      actualizadoPorId: session.sub,
    };

    if (id) {
      const r = await prisma.banner.updateMany({ where: { id }, data: datos });
      if (r.count !== 1) return { error: "Ese banner ya no existe. Recarga la página." };
    } else {
      // Nuevo al final de la rotación.
      const max = await prisma.banner.aggregate({ _max: { orden: true } });
      await prisma.banner.create({
        data: { ...datos, orden: (max._max.orden ?? 0) + 1, creadoPorId: session.sub },
      });
    }

    refrescar();
    return { ok: id ? "Banner actualizado." : activo ? "Banner creado y publicado." : "Banner creado (inactivo)." };
  } catch (e) {
    console.error("[banners] guardar:", e);
    return { error: "No autorizado o error al guardar el banner." };
  }
}

/** Activar / dar de baja. Reversible con un clic, por eso no pide confirmación. */
export async function cambiarActivoBanner(id: string, activo: boolean): Promise<ActionState> {
  try {
    const session = await exigirEscritura(SECCION);
    await prisma.banner.update({ where: { id }, data: { activo, actualizadoPorId: session.sub } });
    refrescar();
    return { ok: activo ? "Banner activado." : "Banner dado de baja." };
  } catch {
    return { error: "No se pudo cambiar el estado del banner." };
  }
}

/** Sube o baja un puesto en la rotación (intercambia `orden` con el vecino). */
export async function moverBanner(id: string, direccion: "arriba" | "abajo"): Promise<ActionState> {
  try {
    await exigirEscritura(SECCION);
    const todos = await prisma.banner.findMany({
      select: { id: true, orden: true },
      orderBy: [{ orden: "asc" }, { creadoEn: "asc" }],
    });
    const i = todos.findIndex((b) => b.id === id);
    const j = direccion === "arriba" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= todos.length) return {};

    // Se renumera todo en orden 1..n: así dos banners con el mismo `orden` no se traban.
    const nuevo = [...todos];
    [nuevo[i], nuevo[j]] = [nuevo[j], nuevo[i]];
    await prisma.$transaction(
      nuevo.map((b, k) => prisma.banner.update({ where: { id: b.id }, data: { orden: k + 1 } })),
    );
    refrescar();
    return {};
  } catch {
    return { error: "No se pudo cambiar el orden." };
  }
}

/** Copia inactiva al final, para repetir una campaña cambiando solo las fechas. */
export async function duplicarBanner(id: string): Promise<ActionState> {
  try {
    const session = await exigirEscritura(SECCION);
    const b = await prisma.banner.findUnique({ where: { id } });
    if (!b) return { error: "Ese banner ya no existe." };
    const max = await prisma.banner.aggregate({ _max: { orden: true } });
    await prisma.banner.create({
      data: {
        tipo: b.tipo,
        etiqueta: b.etiqueta,
        titulo: b.titulo ? `${b.titulo} (copia)`.slice(0, LARGO.titulo) : null,
        bajada: b.bajada,
        imagen: b.imagen,
        imagenMovil: b.imagenMovil,
        video: b.video,
        linea: b.linea,
        productoId: b.productoId,
        ctaTexto: b.ctaTexto,
        ctaUrl: b.ctaUrl,
        activo: false,
        orden: (max._max.orden ?? 0) + 1,
        creadoPorId: session.sub,
      },
    });
    refrescar();
    return { ok: "Copia creada (inactiva). Ajusta las fechas y actívala." };
  } catch {
    return { error: "No se pudo duplicar el banner." };
  }
}

/** Solo un banner inactivo se elimina: uno en vivo nunca desaparece por un clic de más. */
export async function eliminarBanner(id: string): Promise<ActionState> {
  try {
    await exigirEscritura(SECCION);
    const r = await prisma.banner.deleteMany({ where: { id, activo: false } });
    if (r.count !== 1) return { error: "Primero da de baja el banner; después puedes eliminarlo." };
    refrescar();
    return { ok: "Banner eliminado." };
  } catch {
    return { error: "No se pudo eliminar el banner." };
  }
}

// ─────────────────────────── Imagen ───────────────────────────

const TIPOS_IMAGEN = new Set(["image/jpeg", "image/png", "image/webp"]);
/** El navegador ya reduce a 1920 px; esto es el cinturón por si llega un original. */
const MAX_BYTES = 4 * 1024 * 1024;

/** Sube la imagen a la carpeta Banners de Drive y devuelve su link. No toca la base. */
export async function subirImagenBanner(formData: FormData): Promise<{ url?: string; error?: string }> {
  try {
    await exigirEscritura(SECCION);
    const archivo = formData.get("archivo");
    if (!(archivo instanceof File) || archivo.size === 0) return { error: "Selecciona una imagen." };
    if (!TIPOS_IMAGEN.has(archivo.type)) return { error: "Formato no soportado: usa JPG, PNG o WebP." };
    if (archivo.size > MAX_BYTES) return { error: "La imagen pesa más de 4 MB. Prueba con una más pequeña." };

    const ext = archivo.type === "image/png" ? "png" : archivo.type === "image/webp" ? "webp" : "jpg";
    const nombre = `banner-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${ext}`;
    const subido = await subirImagenADrive(
      new Uint8Array(await archivo.arrayBuffer()),
      nombre,
      archivo.type,
      "banners",
    );
    return { url: subido.url };
  } catch (e) {
    console.error("[banners] subir imagen:", e);
    const msg = e instanceof Error ? e.message : "";
    if (msg.includes("No autorizado")) return { error: "No tienes permiso para subir imágenes." };
    if (msg.includes("no configurado")) {
      return { error: "Falta configurar la carpeta Banners de Drive en el servidor. Pega el link de la imagen." };
    }
    if (msg.includes("invalid_grant")) return { error: "La autorización de Drive caducó: hay que volver a autorizar la cuenta." };
    return { error: "No se pudo subir la imagen. Intenta de nuevo o pega el link." };
  }
}

// ─────────────────────────── Video ───────────────────────────
//
// El video viaja en trozos de 3 MB (Vercel no acepta envíos de más de 4,5 MB): el
// navegador pide abrir la sesión, manda los trozos en orden y el último devuelve el link.

/** Tamaño de cada trozo: múltiplo de 256 KB, como exige Drive (salvo el último). */
const TROZO = 3 * 1024 * 1024;

function errorVideo(e: unknown, accion: string): { error: string } {
  console.error(`[banners] video (${accion}):`, e);
  const msg = e instanceof Error ? e.message : "";
  if (msg.includes("No autorizado")) return { error: "No tienes permiso para subir videos." };
  if (msg.includes("no configurado")) {
    return { error: "Falta configurar la carpeta Videos de Drive en el servidor. Pega el link del video." };
  }
  if (msg.includes("invalid_grant")) return { error: "La autorización de Drive caducó: hay que volver a autorizar la cuenta." };
  return { error: "No se pudo subir el video. Revisa tu conexión e intenta de nuevo." };
}

/** Abre la subida. Devuelve la sesión y el tamaño de trozo que debe usar el navegador. */
export async function iniciarSubidaVideo(datos: {
  tipo: string;
  tamano: number;
}): Promise<{ sesion?: string; trozo?: number; error?: string }> {
  try {
    await exigirEscritura(SECCION);
    if (!(TIPOS_VIDEO as readonly string[]).includes(datos.tipo)) {
      return { error: "Formato no soportado: usa un video MP4 (o WebM)." };
    }
    if (!Number.isInteger(datos.tamano) || datos.tamano <= 0) return { error: "Selecciona un video." };
    if (datos.tamano > VIDEO_MAX_BYTES) {
      return { error: `El video pesa más de ${VIDEO_MAX_MB} MB. Acórtalo o expórtalo en menor calidad (1080p).` };
    }
    const ext = datos.tipo === "video/webm" ? "webm" : "mp4";
    const nombre = `banner-video-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${ext}`;
    const sesion = await iniciarSubidaReanudable(nombre, datos.tipo, datos.tamano, "videos");
    return { sesion, trozo: TROZO };
  } catch (e) {
    return errorVideo(e, "iniciar");
  }
}

/** Sube un trozo. Con el último, publica el archivo y devuelve su link de Drive. */
export async function subirTrozoVideo(formData: FormData): Promise<{ listo?: boolean; url?: string; error?: string }> {
  try {
    await exigirEscritura(SECCION);
    const sesion = String(formData.get("sesion") ?? "");
    const inicio = Number(formData.get("inicio"));
    const total = Number(formData.get("total"));
    const trozo = formData.get("trozo");
    if (!esSesionDrive(sesion)) return { error: "Sesión de subida inválida. Vuelve a elegir el video." };
    if (!(trozo instanceof Blob) || trozo.size === 0 || trozo.size > TROZO) return { error: "Trozo de video inválido." };
    if (!Number.isInteger(inicio) || !Number.isInteger(total) || inicio < 0 || total > VIDEO_MAX_BYTES || inicio + trozo.size > total) {
      return { error: "Trozo de video inválido." };
    }

    const id = await subirTrozo(sesion, new Uint8Array(await trozo.arrayBuffer()), inicio, total);
    if (!id) return { listo: false };
    const url = await publicarArchivoDeCarpeta(id, "videos");
    return { listo: true, url };
  } catch (e) {
    return errorVideo(e, "trozo");
  }
}
