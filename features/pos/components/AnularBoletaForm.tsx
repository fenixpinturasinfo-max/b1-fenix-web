"use client";

import { useActionState, useState } from "react";
import { anularVenta, type ActionState } from "../actions";

/**
 * Anular en dos pasos: primero se abre el motivo, después se confirma. Un botón directo
 * sería demasiado fácil de tocar por error en un mesón, y la anulación no se deshace.
 */
export function AnularBoletaForm({
  ventaId,
  folio,
  cuentaAbierta,
}: {
  ventaId: string;
  folio: string;
  /** La boleta cobró retiros de cuenta: anular los reabre en vez de devolver stock. */
  cuentaAbierta: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(anularVenta, {});

  if (state.ok) {
    return <p role="status" className="rounded-xl bg-lime-400/15 px-4 py-3 text-sm font-semibold text-[#4d7c0f]">✅ {state.ok}</p>;
  }

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="h-10 w-full rounded-xl border border-fenix-600/40 text-sm font-bold text-fenix-600 transition hover:bg-fenix-600/5"
      >
        Anular boleta
      </button>
    );
  }

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`¿Anular la boleta ${folio}? No se puede deshacer.`)) e.preventDefault();
      }}
      className="space-y-3 rounded-xl border border-fenix-600/30 bg-fenix-600/5 p-4"
    >
      <input type="hidden" name="ventaId" value={ventaId} />
      <div>
        <p className="text-sm font-bold text-navy-950">Anular boleta {folio}</p>
        <p className="mt-1 text-xs text-slate-600">
          {cuentaAbierta
            ? "Esta boleta cobró retiros de cuenta abierta: al anularla, esos retiros vuelven a quedar pendientes de cobro en la cuenta del cliente."
            : "Los productos vuelven al stock del local y la venta sale de la caja y de los reportes."}
        </p>
      </div>
      <div>
        <label htmlFor={`motivo-${ventaId}`} className="mb-1 block text-sm font-semibold text-slate-700">
          Motivo *
        </label>
        <input
          id={`motivo-${ventaId}`}
          name="motivo"
          required
          minLength={5}
          maxLength={200}
          autoFocus
          placeholder="Ej: se cobró con débito y era efectivo"
          className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-navy-950 outline-none focus:border-electric-500"
        />
      </div>
      {state.error && <p role="alert" className="text-sm font-semibold text-fenix-600">{state.error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="h-10 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-600 transition hover:border-electric-500"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={pending}
          className="h-10 flex-1 rounded-xl bg-fenix-600 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Anulando…" : "Anular"}
        </button>
      </div>
    </form>
  );
}
