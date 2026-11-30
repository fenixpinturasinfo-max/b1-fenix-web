"use client";

import { useActionState } from "react";
import { guardarRazonSocial, type ActionState } from "../actions";

export interface RazonSocialData {
  id: string;
  razonSocial: string;
  rut: string;
  giro: string | null;
  direccion: string | null;
  comuna: string | null;
  representanteNombre: string | null;
  representanteRut: string | null;
}

const input =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-navy-950 outline-none transition focus:border-electric-500";
const etiqueta = "mb-1 block text-sm font-semibold text-slate-700";

export function RazonSocialForm({ empresa, onDone }: { empresa?: RazonSocialData; onDone?: () => void }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(guardarRazonSocial, {});
  const k = empresa?.id ?? "new";

  return (
    <form action={action} className="space-y-5">
      {empresa && <input type="hidden" name="id" value={empresa.id} />}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Empresa</legend>
        <div className="sm:col-span-2">
          <label className={etiqueta} htmlFor={`rs-nombre-${k}`}>Razón social *</label>
          <input id={`rs-nombre-${k}`} name="razonSocial" required defaultValue={empresa?.razonSocial} placeholder="Comercial Fenix SpA" className={input} />
        </div>
        <div>
          <label className={etiqueta} htmlFor={`rs-rut-${k}`}>RUT *</label>
          <input id={`rs-rut-${k}`} name="rut" required defaultValue={empresa?.rut} placeholder="76.123.456-7" className={input} />
        </div>
        <div>
          <label className={etiqueta} htmlFor={`rs-giro-${k}`}>Giro</label>
          <input id={`rs-giro-${k}`} name="giro" defaultValue={empresa?.giro ?? ""} placeholder="Venta de pinturas e insumos automotrices" className={input} />
        </div>
        <div>
          <label className={etiqueta} htmlFor={`rs-dir-${k}`}>Dirección casa matriz</label>
          <input id={`rs-dir-${k}`} name="direccion" defaultValue={empresa?.direccion ?? ""} placeholder="Av. Principal #123" className={input} />
        </div>
        <div>
          <label className={etiqueta} htmlFor={`rs-comuna-${k}`}>Comuna</label>
          <input id={`rs-comuna-${k}`} name="comuna" defaultValue={empresa?.comuna ?? ""} placeholder="San Bernardo" className={input} />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Representante legal</legend>
        <div>
          <label className={etiqueta} htmlFor={`rs-rep-${k}`}>Nombre</label>
          <input id={`rs-rep-${k}`} name="representanteNombre" defaultValue={empresa?.representanteNombre ?? ""} placeholder="Nombre y apellidos" className={input} />
        </div>
        <div>
          <label className={etiqueta} htmlFor={`rs-reprut-${k}`}>RUT</label>
          <input id={`rs-reprut-${k}`} name="representanteRut" defaultValue={empresa?.representanteRut ?? ""} placeholder="12.345.678-9" className={input} />
        </div>
      </fieldset>

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className="bg-flame h-11 flex-1 rounded-xl font-bold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Guardando…" : empresa ? "Guardar cambios" : "Crear razón social"}
        </button>
        {onDone && (
          <button type="button" onClick={onDone} className="h-11 rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-600">
            Cerrar
          </button>
        )}
      </div>

      {state.error && <p role="alert" className="text-sm font-semibold text-fenix-600">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm font-semibold text-[#4d7c0f]">✅ {state.ok}</p>}
    </form>
  );
}
