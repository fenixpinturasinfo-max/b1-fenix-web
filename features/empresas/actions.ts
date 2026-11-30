"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { exigirEscritura } from "@/lib/auth/guards";
import { normalizarRut } from "@/lib/rut";

export interface ActionState {
  error?: string;
  ok?: string;
}

function revalidar() {
  revalidatePath("/dashboard/configuracion/razones-sociales");
  revalidatePath("/dashboard/configuracion/locales");
  revalidateTag("locales", "max"); // los locales cacheados llevan su razonSocialId
}

/** Crea o edita una razón social (la empresa dueña de una o más tiendas). */
export async function guardarRazonSocial(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await exigirEscritura("config.empresas");

    const id = String(formData.get("id") ?? "") || null;
    const razonSocial = String(formData.get("razonSocial") ?? "").trim().slice(0, 120);
    const rut = normalizarRut(String(formData.get("rut") ?? ""));
    const giro = String(formData.get("giro") ?? "").trim().slice(0, 120) || null;
    const direccion = String(formData.get("direccion") ?? "").trim().slice(0, 160) || null;
    const comuna = String(formData.get("comuna") ?? "").trim().slice(0, 60) || null;
    const representanteNombre = String(formData.get("representanteNombre") ?? "").trim().slice(0, 120) || null;
    const repRutRaw = String(formData.get("representanteRut") ?? "").trim();
    const representanteRut = repRutRaw ? normalizarRut(repRutRaw) : null;

    if (!razonSocial) return { error: "Escribe la razón social." };
    if (!rut) return { error: "RUT de la empresa inválido. Formato: 76.123.456-7." };
    if (repRutRaw && !representanteRut) {
      return { error: "RUT del representante legal inválido. Formato: 12.345.678-9." };
    }

    const existente = await prisma.razonSocial.findUnique({ where: { rut } });
    if (existente && existente.id !== id) {
      return { error: `Ese RUT ya está registrado como ${existente.razonSocial}.` };
    }

    const data = { razonSocial, rut, giro, direccion, comuna, representanteNombre, representanteRut };
    if (id) await prisma.razonSocial.update({ where: { id }, data });
    else await prisma.razonSocial.create({ data });

    revalidar();
    return { ok: id ? "Razón social actualizada." : `Razón social ${razonSocial} creada. Ahora asígnala a sus tiendas en Locales.` };
  } catch {
    return { error: "No autorizado o error al guardar." };
  }
}

/** Elimina una razón social que ninguna tienda usa. Con tiendas asignadas no se puede. */
export async function eliminarRazonSocial(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await exigirEscritura("config.empresas");
    const id = String(formData.get("id") ?? "");
    if (!id) return { error: "Razón social no indicada." };

    const tiendas = await prisma.local.count({ where: { razonSocialId: id } });
    if (tiendas > 0) {
      return { error: `No se puede eliminar: ${tiendas} tienda${tiendas === 1 ? " la usa" : "s la usan"}. Reasígnalas primero en Locales.` };
    }
    await prisma.razonSocial.delete({ where: { id } });
    revalidar();
    return { ok: "Razón social eliminada." };
  } catch {
    return { error: "No autorizado o error al eliminar." };
  }
}
