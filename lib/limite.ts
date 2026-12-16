import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

/**
 * Límite de intentos respaldado en la base.
 *
 * En Vercel cada request puede caer en una instancia distinta, así que un contador en
 * memoria no frena nada: el conteo vive en la tabla `IntentoAcceso`. Cada intento es una
 * fila con un hash de "tipo:valor" (p. ej. "login-email:ana@x.cl"), y el límite es
 * "no más de N filas de esa clave en los últimos M minutos".
 */

function hashClave(clave: string): string {
  return createHash("sha256").update(clave).digest("hex");
}

/** IP del cliente según el proxy de Vercel (primer salto de x-forwarded-for). */
export async function ipCliente(): Promise<string> {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return h.get("x-real-ip")?.trim() || "desconocida";
}

/** ¿Esa clave ya llegó a `max` intentos en la ventana? */
export async function excedeLimite(clave: string, max: number, ventanaMin: number): Promise<boolean> {
  const desde = new Date(Date.now() - ventanaMin * 60_000);
  const n = await prisma.intentoAcceso.count({
    where: { clave: hashClave(clave), creadoEn: { gte: desde } },
  });
  return n >= max;
}

/** Cuenta un intento para cada clave. De paso, a veces depura lo de más de un día. */
export async function registrarIntento(...claves: string[]): Promise<void> {
  await prisma.intentoAcceso.createMany({
    data: claves.map((c) => ({ clave: hashClave(c) })),
  });
  if (Math.random() < 0.02) {
    await prisma.intentoAcceso
      .deleteMany({ where: { creadoEn: { lt: new Date(Date.now() - 24 * 3600_000) } } })
      .catch(() => {});
  }
}

/** Borra los intentos de una clave (p. ej. login exitoso). */
export async function limpiarIntentos(clave: string): Promise<void> {
  await prisma.intentoAcceso.deleteMany({ where: { clave: hashClave(clave) } });
}
