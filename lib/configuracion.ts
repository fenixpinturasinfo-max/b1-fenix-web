import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

/**
 * Configuración general del sistema (Configuración › General).
 *
 * Vive en una sola fila. Si la fila no existe —o la base no responde— rigen estos valores:
 * el catálogo publicado, que es como se comportaba el sitio antes de existir la opción.
 */
export interface ConfiguracionGeneral {
  /** ¿La web pública muestra artículos, precios y carro de compras? */
  catalogoWebPublicado: boolean;
  actualizadoEn: Date | null;
  actualizadoPor: string | null;
}

const POR_DEFECTO: ConfiguracionGeneral = {
  catalogoWebPublicado: true,
  actualizadoEn: null,
  actualizadoPor: null,
};

export const ID_CONFIGURACION = "general";
export const CACHE_TAG_CONFIGURACION = "configuracion";

const leer = unstable_cache(
  async (): Promise<ConfiguracionGeneral> => {
    const fila = await prisma.configuracionGeneral.findUnique({ where: { id: ID_CONFIGURACION } });
    if (!fila) return POR_DEFECTO;
    return {
      catalogoWebPublicado: fila.catalogoWebPublicado,
      actualizadoEn: fila.actualizadoEn,
      actualizadoPor: fila.actualizadoPor,
    };
  },
  ["configuracion-general"],
  { tags: [CACHE_TAG_CONFIGURACION], revalidate: 600 },
);

export async function getConfiguracionGeneral(): Promise<ConfiguracionGeneral> {
  try {
    const c = await leer();
    // unstable_cache serializa a JSON: la fecha vuelve como texto.
    return { ...c, actualizadoEn: c.actualizadoEn ? new Date(c.actualizadoEn) : null };
  } catch {
    return POR_DEFECTO;
  }
}

/** Atajo para la web pública: ¿se muestran artículos y se puede comprar? */
export async function catalogoWebPublicado(): Promise<boolean> {
  return (await getConfiguracionGeneral()).catalogoWebPublicado;
}
