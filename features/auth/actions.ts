"use server";

import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  clearSessionCookie,
  setSessionCookie,
  signSession,
} from "@/lib/auth/session";
import { excedeLimite, ipCliente, limpiarIntentos, registrarIntento } from "@/lib/limite";

/**
 * Freno a la fuerza bruta: 5 claves erradas por cuenta o 30 por IP en 15 minutos.
 * El límite por IP es más holgado porque un local entero sale por la misma conexión.
 */
const MAX_POR_CUENTA = 5;
const MAX_POR_IP = 30;
const VENTANA_MIN = 15;
const BLOQUEADO = `Demasiados intentos fallidos. Espera ${VENTANA_MIN} minutos e inténtalo de nuevo.`;

export interface LoginState {
  error?: string;
}

export async function login(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Ingresa tu correo y contraseña." };
  }

  const claveCuenta = `login-email:${email}`;
  const claveIp = `login-ip:${await ipCliente()}`;
  if (
    (await excedeLimite(claveCuenta, MAX_POR_CUENTA, VENTANA_MIN)) ||
    (await excedeLimite(claveIp, MAX_POR_IP, VENTANA_MIN))
  ) {
    return { error: BLOQUEADO };
  }

  const usuario = await prisma.usuario.findUnique({
    where: { email },
    include: { local: true },
  });

  // Se compara igual aunque el usuario no exista: el tiempo de respuesta no delata qué
  // correos son válidos.
  const hash = usuario?.passwordHash ?? "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";
  const ok = await bcrypt.compare(password, hash);
  if (!usuario || !usuario.activo || !ok) {
    await registrarIntento(claveCuenta, claveIp);
    return { error: "Credenciales incorrectas." };
  }
  await limpiarIntentos(claveCuenta);

  const token = await signSession({
    sub: usuario.id,
    email: usuario.email,
    nombre: usuario.nombre,
    rol: usuario.rol,
    localId: usuario.localId,
    localNombre: usuario.local?.nombre ?? null,
  });
  await setSessionCookie(token);

  redirect("/dashboard");
}

export async function logout() {
  await clearSessionCookie();
  redirect("/login");
}
