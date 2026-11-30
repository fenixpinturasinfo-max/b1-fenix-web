"use client";

import { useActionState, useState } from "react";
import { cambiarPoliticaTransferencias, type ActionState } from "../actions";

type Politica = "PERMITIR" | "AVISAR" | "BLOQUEAR";

const OPCIONES: { valor: Politica; titulo: string; detalle: string }[] = [
  {
    valor: "PERMITIR",
    titulo: "Permitir",
    detalle: "Se transfiere sin avisos, igual que entre tiendas de la misma empresa.",
  },
  {
    valor: "AVISAR",
    titulo: "Permitir con aviso",
    detalle:
      "Se transfiere, pero el sistema advierte que es entre empresas distintas y deja el documento marcado para emitir la guía o factura.",
  },
  {
    valor: "BLOQUEAR",
    titulo: "Bloquear",
    detalle: "No se puede transferir entre empresas distintas: hay que hacerlo como venta y compra.",
  },
];

/**
 * Tarjeta "Transferencias entre razones sociales". Mover stock entre tiendas de distinta
 * empresa es, legalmente, una venta entre ellas; cada negocio decide cuánto lo controla.
 */
export function TransferenciasEntreEmpresas({
  politica,
  hayVariasEmpresas,
  puedeEditar,
}: {
  politica: Politica;
  /** Si no hay al menos dos razones sociales con tiendas, la regla no tiene efecto todavía. */
  hayVariasEmpresas: boolean;
  puedeEditar: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(cambiarPoliticaTransferencias, {});
  const [elegida, setElegida] = useState<Politica>(politica);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6" aria-labelledby="cfg-transf">
      <h2 id="cfg-transf" className="text-lg font-bold text-navy-950">
        Transferencias entre razones sociales
      </h2>
      <p className="mt-1 max-w-xl text-sm text-slate-500">
        Qué hace el sistema cuando se transfiere stock entre tiendas de distinta empresa. Entre
        tiendas de la misma razón social la transferencia siempre es libre.
      </p>
      {!hayVariasEmpresas && (
        <p className="mt-2 text-sm text-slate-400">
          Hoy no tiene efecto: se necesita al menos dos razones sociales con tiendas asignadas.
        </p>
      )}

      <form action={action} className="mt-4">
        <fieldset disabled={!puedeEditar} className="grid gap-3 sm:grid-cols-3">
          <legend className="sr-only">Política de transferencias</legend>
          {OPCIONES.map((o) => (
            <label
              key={o.valor}
              className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition ${
                elegida === o.valor ? "border-electric-500 bg-electric-50/50" : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <input
                type="radio"
                name="politica"
                value={o.valor}
                checked={elegida === o.valor}
                onChange={() => setElegida(o.valor)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#0e518d]"
              />
              <span>
                <span className="block text-sm font-bold text-navy-950">{o.titulo}</span>
                <span className="mt-0.5 block text-sm text-slate-600">{o.detalle}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {puedeEditar ? (
          <button
            type="submit"
            disabled={pending || elegida === politica}
            className="mt-4 h-11 rounded-xl border border-electric-600 px-5 text-sm font-bold text-electric-600 transition hover:bg-electric-600 hover:text-white disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-electric-600"
          >
            {pending ? "Guardando…" : "Guardar"}
          </button>
        ) : (
          <p className="mt-4 text-sm text-slate-400">Tu perfil puede consultar esta opción, pero no cambiarla.</p>
        )}
      </form>

      {state.error && <p role="alert" className="mt-3 text-sm font-semibold text-fenix-600">{state.error}</p>}
      {state.ok && <p role="status" className="mt-3 text-sm font-semibold text-[#4d7c0f]">✅ {state.ok}</p>}
    </section>
  );
}
