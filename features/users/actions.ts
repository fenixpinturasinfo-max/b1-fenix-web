"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { exigirEscritura } from "@/lib/auth/guards";
import type { SessionPayload } from "@/lib/auth/session";
import { ROLES, SIN_LOCAL, type RolValido } from "./roles";

export interface ActionState {
  error?: string;
  ok?: string;
}

const RUTA = "/dashboard/configuracion/usuarios";
const MIN_CLAVE = 8;

async function requireAdmin() {
  return exigirEscritura("config.usuarios");
}

/**
 * Las cuentas de Administrador solo las toca otro Administrador. Sin esta regla, un perfil
 * al que se le dio permiso sobre Usuarios (p. ej. Gerente) podría crearse un Administrador,
 * o cambiarle la contraseña a uno y entrar con su cuenta: escalada de privilegios.
 */
function puedeTocarAdmins(sesion: SessionPayload): boolean {
  return sesion.rol === "ADMINISTRADOR";
}

/** ¿Queda algún otro Administrador activo además de `salvoId`? Nunca dejar el sistema sin uno. */
async function quedaOtroAdmin(salvoId: string): Promise<boolean> {
  const n = await prisma.usuario.count({
    where: { rol: "ADMINISTRADOR", activo: true, id: { not: salvoId } },
  });
  return n > 0;
}

function leerDatos(formData: FormData) {
  const rol = String(formData.get("rol") ?? "") as RolValido;
  return {
    nombre: String(formData.get("nombre") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    rol,
    localId: SIN_LOCAL.includes(rol) ? null : String(formData.get("localId") ?? "") || null,
  };
}

function validarDatos(d: ReturnType<typeof leerDatos>): string | null {
  if (!d.nombre || !d.email || !ROLES.includes(d.rol)) return "Completa todos los campos.";
  if (d.nombre.length > 80) return "El nombre es demasiado largo.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return "El correo no es válido.";
  if (!SIN_LOCAL.includes(d.rol) && !d.localId) return "Asigna un local para este rol.";
  return null;
}

export async function crearUsuario(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const sesion = await requireAdmin();
    const d = leerDatos(formData);
    const password = String(formData.get("password") ?? "");

    const invalido = validarDatos(d);
    if (invalido) return { error: invalido };
    if (password.length < MIN_CLAVE) {
      return { error: `La contraseña debe tener al menos ${MIN_CLAVE} caracteres.` };
    }
    if (d.rol === "ADMINISTRADOR" && !puedeTocarAdmins(sesion)) {
      return { error: "Solo un Administrador puede crear otro Administrador." };
    }

    const existe = await prisma.usuario.findUnique({ where: { email: d.email } });
    if (existe) return { error: "Ya existe un usuario con ese correo." };

    await prisma.usuario.create({
      data: { ...d, passwordHash: await bcrypt.hash(password, 10) },
    });

    revalidatePath(RUTA);
    return { ok: `Usuario ${d.nombre} creado.` };
  } catch {
    return { error: "No autorizado o error al crear." };
  }
}

/** Edita nombre, correo, rol y local. El cambio de rol rige en la siguiente navegación del usuario. */
export async function editarUsuario(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const sesion = await requireAdmin();
    const id = String(formData.get("id") ?? "");
    const actual = id ? await prisma.usuario.findUnique({ where: { id } }) : null;
    if (!actual) return { error: "El usuario ya no existe." };

    const d = leerDatos(formData);
    const invalido = validarDatos(d);
    if (invalido) return { error: invalido };

    if ((actual.rol === "ADMINISTRADOR" || d.rol === "ADMINISTRADOR") && !puedeTocarAdmins(sesion)) {
      return { error: "Solo un Administrador puede editar o asignar el rol Administrador." };
    }
    if (id === sesion.sub && d.rol !== actual.rol) {
      return { error: "No puedes cambiar tu propio rol: pídeselo a otro Administrador." };
    }
    if (actual.rol === "ADMINISTRADOR" && d.rol !== "ADMINISTRADOR" && actual.activo && !(await quedaOtroAdmin(id))) {
      return { error: "Es el único Administrador activo: crea otro antes de cambiarle el rol." };
    }
    if (d.email !== actual.email) {
      const otro = await prisma.usuario.findUnique({ where: { email: d.email } });
      if (otro) return { error: "Ya existe un usuario con ese correo." };
    }

    await prisma.usuario.update({ where: { id }, data: d });
    revalidatePath(RUTA);
    return { ok: "Cambios guardados." };
  } catch {
    return { error: "No autorizado o error al guardar." };
  }
}

export async function toggleUsuarioActivo(formData: FormData) {
  const sesion = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id || id === sesion.sub) return; // no puede desactivarse a sí mismo

  const usuario = await prisma.usuario.findUnique({ where: { id } });
  if (!usuario) return;
  if (usuario.rol === "ADMINISTRADOR" && !puedeTocarAdmins(sesion)) return;
  if (usuario.activo && usuario.rol === "ADMINISTRADOR" && !(await quedaOtroAdmin(id))) return;

  await prisma.usuario.update({
    where: { id },
    data: { activo: !usuario.activo },
  });
  revalidatePath(RUTA);
}

export async function resetPassword(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const sesion = await requireAdmin();
    const id = String(formData.get("id") ?? "");
    const password = String(formData.get("password") ?? "");
    if (!id || password.length < MIN_CLAVE) {
      return { error: `La contraseña debe tener al menos ${MIN_CLAVE} caracteres.` };
    }
    if (password.length > 72) return { error: "La contraseña es demasiado larga (máx. 72)." };

    const usuario = await prisma.usuario.findUnique({ where: { id }, select: { rol: true, nombre: true } });
    if (!usuario) return { error: "El usuario ya no existe." };
    if (usuario.rol === "ADMINISTRADOR" && !puedeTocarAdmins(sesion)) {
      return { error: "Solo un Administrador puede cambiar la contraseña de otro Administrador." };
    }

    await prisma.usuario.update({
      where: { id },
      data: { passwordHash: await bcrypt.hash(password, 10) },
    });
    revalidatePath(RUTA);
    return { ok: `Contraseña de ${usuario.nombre} actualizada. Entrégasela por un canal privado.` };
  } catch {
    return { error: "No autorizado o error al actualizar la contraseña." };
  }
}
