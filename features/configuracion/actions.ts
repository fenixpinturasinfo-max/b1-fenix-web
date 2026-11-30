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

/**
 * Activa o desactiva el uso de precios de oferta en todo el sistema.
 * No borra nada: apagada, los precios de oferta guardados simplemente dejan de usarse.
 */
export async function cambiarOfertas(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const session = await exigirEscritura("config.general");
    const permitir = formData.get("permitir") === "si";

    await prisma.configuracionGeneral.upsert({
      where: { id: ID_CONFIGURACION },
      update: { ofertasHabilitadas: permitir, actualizadoPor: session.nombre },
      create: { id: ID_CONFIGURACION, ofertasHabilitadas: permitir, actualizadoPor: session.nombre },
    });

    revalidateTag(CACHE_TAG_CONFIGURACION, "max");
    revalidatePath("/"); // la tienda muestra (o deja de mostrar) los precios tachados
    revalidatePath("/dashboard/precios");
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/configuracion/general");

    return {
      ok: permitir
        ? "Ofertas activadas: el precio de oferta vuelve a los formularios y a la tienda."
        : "Ofertas desactivadas: ya no se pide ni se muestra el precio de oferta.",
    };
  } catch {
    return { error: "No se pudo guardar el cambio. Intenta de nuevo." };
  }
}

/** Define qué pasa al transferir stock entre tiendas de distinta razón social. */
export async function cambiarPoliticaTransferencias(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const session = await exigirEscritura("config.general");
    const politica = String(formData.get("politica") ?? "");
    if (politica !== "PERMITIR" && politica !== "AVISAR" && politica !== "BLOQUEAR") {
      return { error: "Opción no válida." };
    }

    await prisma.configuracionGeneral.upsert({
      where: { id: ID_CONFIGURACION },
      update: { transferenciasEntreEmpresas: politica, actualizadoPor: session.nombre },
      create: { id: ID_CONFIGURACION, transferenciasEntreEmpresas: politica, actualizadoPor: session.nombre },
    });

    revalidateTag(CACHE_TAG_CONFIGURACION, "max");
    revalidatePath("/dashboard/inventario/registrar");
    revalidatePath("/dashboard/configuracion/general");
    return { ok: "Regla de transferencias guardada." };
  } catch {
    return { error: "No se pudo guardar el cambio. Intenta de nuevo." };
  }
}
