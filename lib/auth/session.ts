import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE = "fenix_session";
const SESSION_HOURS = 10; // duración de un turno

/**
 * Audiencia exclusiva de la cookie de sesión.
 *
 * Con el mismo AUTH_SECRET se firman también los vales de descuento y los enlaces de
 * aprobación por correo. Sin audiencia, cualquiera de esos tokens —que el sistema entrega
 * al navegador del cajero— pasaba como sesión válida. Exigirla en la verificación separa
 * los tres tipos de token.
 */
const AUDIENCIA_SESION = "fenix:sesion";

const ROLES_VALIDOS = ["ADMINISTRADOR", "GERENTE", "JEFE_LOCAL", "VENDEDOR", "BODEGA", "ENCARGADO_BODEGA"] as const;

export interface SessionPayload {
  sub: string; // userId
  email: string;
  nombre: string;
  rol: (typeof ROLES_VALIDOS)[number];
  localId: string | null;
  localNombre: string | null;
  [key: string]: unknown;
}

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("Falta AUTH_SECRET en las variables de entorno");
  return new TextEncoder().encode(s);
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setAudience(AUDIENCIA_SESION)
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret());
}

/** Firma, vencimiento, audiencia y forma del payload. No consulta la base. */
export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify<SessionPayload>(token, secret(), {
      audience: AUDIENCIA_SESION,
      algorithms: ["HS256"],
    });
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    if (!(ROLES_VALIDOS as readonly string[]).includes(payload.rol as string)) return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * Contrasta el token con la base: el usuario debe seguir activo, y el rol y el local
 * salen de la ficha actual, no del token. Así desactivar a alguien o cambiarle el perfil
 * tiene efecto en el siguiente request, no cuando venza su turno de 10 horas.
 */
export async function sesionVigente(payload: SessionPayload): Promise<SessionPayload | null> {
  const usuario = await prisma.usuario.findUnique({
    where: { id: payload.sub },
    select: {
      id: true,
      email: true,
      nombre: true,
      rol: true,
      activo: true,
      localId: true,
      local: { select: { nombre: true } },
    },
  });
  if (!usuario || !usuario.activo) return null;
  return {
    ...payload,
    sub: usuario.id,
    email: usuario.email,
    nombre: usuario.nombre,
    rol: usuario.rol,
    localId: usuario.localId,
    localNombre: usuario.local?.nombre ?? null,
  };
}

/**
 * Sesión del usuario actual (Server Components / Server Actions).
 * Cacheada por request: una página llama a varios guards y basta una consulta.
 */
export const getSession = cache(async (): Promise<SessionPayload | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;
  return sesionVigente(payload);
});

export async function setSessionCookie(token: string) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 60 * 60,
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
