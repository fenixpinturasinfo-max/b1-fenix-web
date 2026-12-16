import type { Prisma } from "@/lib/generated/prisma/client";

/**
 * Bloquea la fila de la caja hasta el fin de la transacción y dice si sigue abierta.
 *
 * Venta, cierre y anulación pasan por acá: con la fila tomada, un cierre espera a que
 * termine la venta en curso (y su arqueo la incluye), y una venta que llega después del
 * cierre ve la caja cerrada en vez de colarse en un arqueo ya firmado.
 */
export async function cajaAbiertaBloqueada(
  tx: Prisma.TransactionClient,
  cajaId: string,
): Promise<boolean> {
  const filas = await tx.$queryRaw<{ estado: string }[]>`
    SELECT "estado"::text AS estado FROM "CajaSesion" WHERE "id" = ${cajaId} FOR UPDATE`;
  return filas[0]?.estado === "ABIERTA";
}
