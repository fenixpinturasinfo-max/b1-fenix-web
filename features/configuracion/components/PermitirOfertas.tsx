"use client";

import { useActionState } from "react";
import { cambiarOfertas, type ActionState } from "../actions";

/**
 * Tarjeta "Ofertas": decide si el sistema usa el precio de oferta (el "precio antes"
 * que se muestra tachado). Apagada, el campo no existe para nadie, que es lo que evita
 * que se confunda con el precio de venta.
 */
export function PermitirOfertas({
  habilitadas,
  productosConOferta,
  puedeEditar,
}: {
  habilitadas: boolean;
  /** Productos que tienen un precio de oferta guardado (se vea o no). */
  productosConOferta: number;
  puedeEditar: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(cambiarOfertas, {});

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6" aria-labelledby="cfg-ofertas">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="cfg-ofertas" className="text-lg font-bold text-navy-950">
            Permitir ofertas
          </h2>
          <p className="mt-1 max-w-xl text-sm text-slate-500">
            Una oferta muestra el precio normal tachado junto al precio de venta (por ejemplo{" "}
            <span className="font-semibold text-navy-950">$11.574</span>{" "}
            <span className="line-through">$23.450</span>). Si no se van a usar, es mejor dejarlo
            apagado: así el formulario de precios pide solo costo y venta.
          </p>
        </div>
        <span
          role="status"
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-bold ${
            habilitadas ? "bg-lime-400/15 text-[#4d7c0f]" : "bg-slate-100 text-slate-600"
          }`}
        >
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${habilitadas ? "bg-[#65a30d]" : "bg-slate-400"}`} />
          {habilitadas ? "Activadas" : "Desactivadas"}
        </span>
      </div>

      <ul className="mt-4 space-y-1.5 text-sm text-slate-600">
        {habilitadas ? (
          <>
            <li>· El campo “Precio antes de la oferta” aparece al editar precios y en la plantilla de Excel.</li>
            <li>· La tienda y la lista de precios muestran el precio tachado y el % de descuento.</li>
          </>
        ) : (
          <>
            <li>· El campo de oferta no aparece al editar precios ni en la plantilla de Excel.</li>
            <li>· La tienda y la lista de precios muestran solo el precio de venta.</li>
            <li>
              · No se borra nada
              {productosConOferta > 0
                ? `: ${productosConOferta} producto${productosConOferta === 1 ? " tiene" : "s tienen"} una oferta guardada que volverá a verse al activar.`
                : "."}
            </li>
          </>
        )}
      </ul>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        {puedeEditar ? (
          <form action={action}>
            <input type="hidden" name="permitir" value={habilitadas ? "no" : "si"} />
            <button
              type="submit"
              disabled={pending}
              className={`h-11 rounded-xl px-5 text-sm font-bold transition disabled:opacity-50 ${
                habilitadas
                  ? "border border-slate-300 text-slate-700 hover:border-fenix-600 hover:text-fenix-600"
                  : "border border-electric-600 text-electric-600 hover:bg-electric-600 hover:text-white"
              }`}
            >
              {pending ? "Guardando…" : habilitadas ? "Desactivar ofertas" : "Activar ofertas"}
            </button>
          </form>
        ) : (
          <p className="text-sm text-slate-400">Tu perfil puede consultar esta opción, pero no cambiarla.</p>
        )}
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
