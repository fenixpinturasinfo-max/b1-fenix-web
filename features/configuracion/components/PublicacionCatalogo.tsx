"use client";

import { useActionState } from "react";
import { cambiarPublicacionCatalogo, type ActionState } from "../actions";

/**
 * Tarjeta "Catálogo en la web": estado actual, qué ve el público en cada caso y un único
 * botón para pasar al otro estado. Es un cambio visible para los clientes, así que pide
 * confirmación y deja escrito quién lo hizo y cuándo.
 */
export function PublicacionCatalogo({
  publicado,
  productosActivos,
  actualizado,
  puedeEditar,
}: {
  publicado: boolean;
  productosActivos: number;
  /** "30-11-2026 15:20 · Nelson", ya formateado en el servidor. */
  actualizado: string | null;
  puedeEditar: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(cambiarPublicacionCatalogo, {});

  const confirmar = (e: React.FormEvent<HTMLFormElement>) => {
    const pregunta = publicado
      ? "¿Ocultar el catálogo de la web?\n\nLos clientes dejarán de ver artículos y precios, y no podrán comprar en línea. El POS y el inventario siguen funcionando igual."
      : `¿Publicar el catálogo en la web?\n\nLos clientes verán los ${productosActivos} artículos activos con sus precios actuales y podrán comprar en línea.`;
    if (!window.confirm(pregunta)) e.preventDefault();
  };

  const punto = "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6" aria-labelledby="cfg-catalogo">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="cfg-catalogo" className="text-lg font-bold text-navy-950">
            Catálogo en la web
          </h2>
          <p className="mt-1 max-w-xl text-sm text-slate-500">
            Decide si la tienda pública muestra los artículos. Úsalo mientras se afina la lista de
            precios: nada se borra, solo deja de verse.
          </p>
        </div>
        <span
          role="status"
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-bold ${
            publicado ? "bg-lime-400/15 text-[#4d7c0f]" : "bg-slate-100 text-slate-600"
          }`}
        >
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${publicado ? "bg-[#65a30d]" : "bg-slate-400"}`} />
          {publicado ? "Publicado" : "Oculto"}
        </span>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div
          className={`rounded-xl border p-4 ${publicado ? "border-electric-500 bg-electric-50/50" : "border-slate-200"}`}
        >
          <p className="text-sm font-bold text-navy-950">Publicado {publicado && "· ahora"}</p>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-600">
            <li className="flex gap-2"><span className={`${punto} bg-[#65a30d]`} />Artículos, precios y buscador visibles</li>
            <li className="flex gap-2"><span className={`${punto} bg-[#65a30d]`} />Carro de compras y pago con Webpay</li>
            <li className="flex gap-2"><span className={`${punto} bg-[#65a30d]`} />Asistente de kits</li>
          </ul>
        </div>
        <div
          className={`rounded-xl border p-4 ${!publicado ? "border-electric-500 bg-electric-50/50" : "border-slate-200"}`}
        >
          <p className="text-sm font-bold text-navy-950">Oculto {!publicado && "· ahora"}</p>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-600">
            <li className="flex gap-2"><span className={`${punto} bg-slate-400`} />Sin artículos ni precios en la web</li>
            <li className="flex gap-2"><span className={`${punto} bg-slate-400`} />Sin carro ni compra en línea</li>
            <li className="flex gap-2"><span className={`${punto} bg-[#65a30d]`} />Aviso “catálogo en actualización” con cotización por WhatsApp</li>
            <li className="flex gap-2"><span className={`${punto} bg-[#65a30d]`} />POS, inventario y precios internos sin cambios</li>
          </ul>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        {puedeEditar ? (
          <form action={action} onSubmit={confirmar}>
            <input type="hidden" name="publicar" value={publicado ? "no" : "si"} />
            <button
              type="submit"
              disabled={pending}
              className={`h-11 rounded-xl px-5 text-sm font-bold transition disabled:opacity-50 ${
                publicado
                  ? "border border-slate-300 text-slate-700 hover:border-fenix-600 hover:text-fenix-600"
                  : "bg-flame text-white hover:opacity-90"
              }`}
            >
              {pending ? "Guardando…" : publicado ? "Ocultar catálogo de la web" : "Publicar catálogo en la web"}
            </button>
          </form>
        ) : (
          <p className="text-sm text-slate-400">Tu perfil puede consultar esta opción, pero no cambiarla.</p>
        )}
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm font-bold text-electric-600 hover:underline"
        >
          Ver la tienda ↗
        </a>
        <span className="text-xs text-slate-400 sm:ml-auto">
          {actualizado ? `Último cambio: ${actualizado}` : "Sin cambios registrados"}
        </span>
      </div>

      {state.error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-fenix-600">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="mt-3 text-sm font-semibold text-[#4d7c0f]">
          ✅ {state.ok}
        </p>
      )}
    </section>
  );
}
