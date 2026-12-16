/**
 * Reintento ante choque de folio.
 *
 * Los correlativos por local (boletas SB-000123) se calculan como "último + 1" dentro de
 * la transacción. Dos cajas del mismo local cobrando en el mismo instante leen el mismo
 * último y la segunda choca con el índice único (localId, correlativo): Prisma lanza
 * P2002 y la transacción entera se deshace —stock incluido—. Repetirla es seguro: la
 * segunda vuelta ya ve el folio de la primera.
 *
 * Solo se reintenta P2002; cualquier otro error (stock, carrera de retiros…) sube tal cual.
 */
export async function conReintentoDeFolio<T>(fn: () => Promise<T>, intentos = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const choque = (e as { code?: string } | null)?.code === "P2002";
      if (!choque || i >= intentos) throw e;
      // Espera corta y desigual, para que dos cajas no vuelvan a chocar en el mismo ms
      await new Promise((r) => setTimeout(r, 15 + Math.random() * 60));
    }
  }
}
