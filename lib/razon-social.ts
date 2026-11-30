import { prisma } from "@/lib/prisma";
import { esRolGlobal } from "@/lib/auth/permissions";
import { getHayRazonesSociales, getLocalesActivos } from "@/lib/cache";

/**
 * Regla: una tienda no opera sin razón social asignada.
 *
 * Toda operación que genera un documento (venta, caja, pedido, factura, orden de compra,
 * recepción, movimiento de stock, toma) pertenece legalmente a la empresa dueña de la
 * tienda. Si la tienda no dice de qué empresa es, el documento nacería sin RUT emisor y
 * después no hay cómo saber a cuál atribuirlo.
 *
 * La regla empieza a regir cuando existe al menos una razón social: antes de eso el
 * sistema todavía no se configuró con empresas y bloquear dejaría las cajas detenidas el
 * día del despliegue, sin que nadie alcance a cargarlas.
 */

/** Mensaje de error si la tienda no puede operar todavía; `null` si puede. */
export async function faltaRazonSocial(localId: string): Promise<string | null> {
  const local = await prisma.local.findUnique({
    where: { id: localId },
    select: { nombre: true, razonSocialId: true },
  });
  if (!local || local.razonSocialId) return null;
  if ((await prisma.razonSocial.count()) === 0) return null;
  return `La tienda ${local.nombre} no tiene razón social asignada. Un administrador debe elegirla en Configuración › Locales antes de operar en esta tienda.`;
}

/**
 * Tiendas activas sin razón social que le incumben a esta persona: la suya, o todas si
 * ve toda la cadena. Alimenta el aviso fijo del dashboard; usa datos cacheados porque
 * corre en cada navegación.
 */
export async function tiendasSinRazonSocial(session: {
  rol: string;
  localId: string | null;
}): Promise<string[]> {
  if (!(await getHayRazonesSociales())) return [];
  const locales = await getLocalesActivos();
  return locales
    .filter((l) => !l.razonSocialId && (esRolGlobal(session.rol) || l.id === session.localId))
    .map((l) => l.nombre);
}
