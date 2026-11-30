import { formatearRut } from "@/lib/rut";

/** Lo mínimo de una razón social para encabezar un documento. */
export interface DatosRazonSocial {
  razonSocial: string;
  rut: string;
  giro: string | null;
  direccion: string | null;
  comuna: string | null;
}

/**
 * Líneas legales del emisor para boletas, facturas y órdenes de compra: la empresa dueña
 * de la tienda donde se hizo el documento. Devuelve null si la tienda aún no tiene razón
 * social asignada; en ese caso el documento se muestra como antes, solo con la marca.
 */
export function lineasEmisor(rs: DatosRazonSocial | null | undefined): string[] | null {
  if (!rs) return null;
  const domicilio = [rs.direccion, rs.comuna].filter(Boolean).join(", ");
  return [
    rs.razonSocial,
    `RUT ${formatearRut(rs.rut)}`,
    ...(rs.giro ? [`Giro: ${rs.giro}`] : []),
    ...(domicilio ? [`Casa matriz: ${domicilio}`] : []),
  ];
}
