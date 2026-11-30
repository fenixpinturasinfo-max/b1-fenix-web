"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { exigirEscritura } from "@/lib/auth/guards";
import { CACHE_TAG_CONFIGURACION, ID_CONFIGURACION } from "@/lib/configuracion";

export interface ActionState {
  error?: string;
  ok?: string;
}

/** Publica u oculta el catálogo en la web pública. No toca productos, precios ni stock. */
export async function cambiarPublicacionCatalogo(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await exigirEscritura("config.general");
    const publicar = formData.get("publicar") === "si";

    await prisma.configuracionGeneral.upsert({
      where: { id: ID_CONFIGURACION },
      update: { catalogoWebPublicado: publicar, actualizadoPor: session.nombre },
      create: { id: ID_CONFIGURACION, catalogoWebPublicado: publicar, actualizadoPor: session.nombre },
    });

    revalidateTag(CACHE_TAG_CONFIGURACION, "max");
    revalidatePath("/"); // la landing es ISR: sin esto el cambio tardaría minutos en verse
    revalidatePath("/checkout");
    revalidatePath("/dashboard/configuracion/general");

    return {
      ok: publicar
        ? "Catálogo publicado: la web ya muestra los artículos y permite comprar."
        : "Catálogo oculto: la web ya no muestra artículos ni precios.",
    };
  } catch {
    return { error: "No se pudo guardar el cambio. Intenta de nuevo." };
  }
}
