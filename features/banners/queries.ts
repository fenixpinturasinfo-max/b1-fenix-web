import { prisma } from "@/lib/prisma";
import { urlImagenProducto } from "@/lib/imagen-producto";
import { LINEA_INFO, type Linea } from "@/lib/linea";
import type { Product } from "@/features/catalog/types";
import { estadoBanner, type EstadoBanner, type TipoBanner } from "./reglas";
import { urlVideoReproducible } from "@/lib/video-banner";

/** Ancho pedido a Drive para las imágenes del banner. */
const ANCHO_ESCRITORIO = 1920;
const ANCHO_MOVIL = 900;

// ─────────────────────────── Administración ───────────────────────────

export interface BannerAdmin {
  id: string;
  tipo: TipoBanner;
  etiqueta: string | null;
  titulo: string | null;
  bajada: string | null;
  imagen: string | null;
  imagenMovil: string | null;
  video: string | null;
  linea: Linea | null;
  productoId: string | null;
  ctaTexto: string | null;
  ctaUrl: string | null;
  activo: boolean;
  /** Fechas como "YYYY-MM-DD" (día chileno) para el formulario; `hasta` es el último día incluido. */
  desde: string | null;
  hasta: string | null;
  desdeMs: number | null;
  hastaMs: number | null;
  orden: number;
  estado: EstadoBanner;
  /** Problemas que el gerente debe ver sin abrir el banner. */
  avisos: string[];
  miniatura: string | null;
  producto: { nombre: string; sku: string; precioVenta: number } | null;
  actualizado: string;
}

const diaChile = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" });
const fechaHora = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

export async function getBannersAdmin(): Promise<BannerAdmin[]> {
  const ahora = new Date();
  const filas = await prisma.banner.findMany({
    orderBy: [{ orden: "asc" }, { creadoEn: "asc" }],
    include: {
      producto: {
        select: { nombre: true, sku: true, precioVenta: true, imagen: true, activo: true, stocks: { select: { cantidad: true } } },
      },
      creadoPor: { select: { nombre: true } },
      actualizadoPor: { select: { nombre: true } },
    },
  });

  return filas.map((b) => {
    const estado = estadoBanner(b, ahora);
    const avisos: string[] = [];
    if (b.tipo === "PRODUCTO") {
      if (!b.producto) avisos.push("El producto fue eliminado: el banner no se muestra.");
      else {
        const stock = b.producto.stocks.reduce((n, s) => n + Math.max(0, s.cantidad), 0);
        if (!b.producto.activo) avisos.push("Producto inactivo: el banner no se está mostrando.");
        else if (stock === 0) avisos.push("Sin stock en ningún local: el banner no se está mostrando.");
        else if (stock <= 5) avisos.push(`Quedan ${stock} u.`);
      }
    }
    if (estado === "EN_VIVO" && b.hasta) {
      const horas = (b.hasta.getTime() - ahora.getTime()) / 3_600_000;
      if (horas <= 24) avisos.push("Vence hoy.");
      else if (horas <= 48) avisos.push("Vence mañana.");
    }

    // `hasta` se guarda como el inicio del día siguiente: el formulario muestra el último día incluido.
    const hastaDia = b.hasta ? diaChile.format(new Date(b.hasta.getTime() - 1)) : null;
    return {
      id: b.id,
      tipo: b.tipo,
      etiqueta: b.etiqueta,
      titulo: b.titulo,
      bajada: b.bajada,
      imagen: b.imagen,
      imagenMovil: b.imagenMovil,
      video: b.video,
      linea: b.linea,
      productoId: b.productoId,
      ctaTexto: b.ctaTexto,
      ctaUrl: b.ctaUrl,
      activo: b.activo,
      desde: b.desde ? diaChile.format(b.desde) : null,
      hasta: hastaDia,
      desdeMs: b.desde?.getTime() ?? null,
      hastaMs: b.hasta?.getTime() ?? null,
      orden: b.orden,
      estado,
      avisos,
      miniatura: urlImagenProducto(b.imagen ?? b.producto?.imagen, 320),
      producto: b.producto ? { nombre: b.producto.nombre, sku: b.producto.sku, precioVenta: b.producto.precioVenta } : null,
      actualizado: `${fechaHora.format(b.actualizadoEn)} · ${b.actualizadoPor?.nombre ?? b.creadoPor.nombre}`,
    };
  });
}

// ─────────────────────────── Tienda ───────────────────────────

/** Lo que viaja al navegador: solo lo que se pinta, sin fechas ni ids internos de más. */
export interface BannerPublico {
  id: string;
  tipo: TipoBanner;
  etiqueta: string | null;
  titulo: string;
  bajada: string | null;
  imagen: string | null;
  imagenMovil: string | null;
  /** URL lista para `<video src>`; `imagen` queda como respaldo (poster). */
  video: string | null;
  cta: { texto: string; href: string } | null;
  /** Solo en banners de artículo: el producto tal como lo usa el carro. */
  producto: Product | null;
}

/**
 * Banners en vivo para la portada, en el orden de la rotación.
 *
 * Se ocultan solos: los vencidos o programados, los de artículo cuyo producto quedó
 * inactivo o sin stock en todos los locales, y —con el catálogo en pausa— los de
 * artículo y línea, que llevan a secciones que en ese momento no existen.
 */
export async function getBannersPublicos(opts: {
  catalogoVisible: boolean;
  ofertas: boolean;
}): Promise<BannerPublico[]> {
  const ahora = new Date();
  const filas = await prisma.banner.findMany({
    where: {
      activo: true,
      AND: [
        { OR: [{ desde: null }, { desde: { lte: ahora } }] },
        { OR: [{ hasta: null }, { hasta: { gt: ahora } }] },
      ],
      ...(opts.catalogoVisible ? {} : { tipo: "PROMOCION" as const }),
    },
    orderBy: [{ orden: "asc" }, { creadoEn: "asc" }],
    include: {
      producto: { include: { categoria: true, stocks: true } },
    },
  });

  const out: BannerPublico[] = [];
  for (const b of filas) {
    if (b.tipo === "PRODUCTO") {
      const p = b.producto;
      if (!p || !p.activo) continue;
      if (p.stocks.every((s) => s.cantidad <= 0)) continue;
      const producto: Product = {
        sku: p.sku,
        slug: p.slug,
        nombre: p.nombre,
        marca: p.marca,
        categoria: p.categoria.slug,
        categoriaNombre: p.categoria.nombre,
        tipo: p.tipo ?? undefined,
        unidad: p.unidad ?? undefined,
        linea: p.linea ?? undefined,
        precioVenta: p.precioVenta,
        precioAnterior: opts.ofertas ? (p.precioAnterior ?? undefined) : undefined,
        imagen: p.imagen ?? undefined,
        destacado: p.destacado,
      };
      out.push({
        id: b.id,
        tipo: b.tipo,
        etiqueta: b.etiqueta,
        titulo: b.titulo ?? p.nombre,
        bajada: b.bajada,
        imagen: urlImagenProducto(b.imagen ?? p.imagen, ANCHO_ESCRITORIO),
        imagenMovil: urlImagenProducto(b.imagenMovil, ANCHO_MOVIL),
        video: null,
        cta: null,
        producto,
      });
      continue;
    }

    if (!b.titulo || !b.imagen) continue;
    const cta =
      b.tipo === "LINEA" && b.linea
        ? { texto: `Ver ${LINEA_INFO[b.linea].nombre.toLowerCase()}`, href: `#linea-${LINEA_INFO[b.linea].slug}` }
        : b.ctaTexto && b.ctaUrl
          ? { texto: b.ctaTexto, href: b.ctaUrl }
          : null;
    out.push({
      id: b.id,
      tipo: b.tipo,
      etiqueta: b.etiqueta,
      titulo: b.titulo,
      bajada: b.bajada,
      imagen: urlImagenProducto(b.imagen, ANCHO_ESCRITORIO),
      imagenMovil: urlImagenProducto(b.imagenMovil, ANCHO_MOVIL),
      video: urlVideoReproducible(b.video),
      cta,
      producto: null,
    });
  }
  return out;
}
