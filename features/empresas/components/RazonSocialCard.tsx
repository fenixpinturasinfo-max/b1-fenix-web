"use client";

import { useActionState, useEffect, useState } from "react";
import { formatearRut } from "@/lib/rut";
import { eliminarRazonSocial, type ActionState } from "../actions";
import { RazonSocialForm, type RazonSocialData } from "./RazonSocialForm";

/** Modal con el formulario: lo comparten "Nueva razón social" y "Editar". */
function ModalFormulario({ empresa, onClose }: { empresa?: RazonSocialData; onClose: () => void }) {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", fn);
    return () => document.removeEventListener("keydown", fn);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={empresa ? `Editar ${empresa.razonSocial}` : "Nueva razón social"}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-navy-950">{empresa ? "✏️ Editar razón social" : "＋ Nueva razón social"}</h2>
            <p className="text-sm text-slate-500">
              Estos datos encabezan las boletas, facturas y órdenes de compra de sus tiendas.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-cloud hover:text-navy-950">
            ✕
          </button>
        </div>
        <RazonSocialForm empresa={empresa} onDone={onClose} />
      </div>
    </div>
  );
}

export function NuevaRazonSocial() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} className="bg-flame h-11 rounded-xl px-5 font-bold leading-[44px] text-white transition hover:opacity-90">
        ＋ Nueva razón social
      </button>
      {abierto && <ModalFormulario onClose={() => setAbierto(false)} />}
    </>
  );
}

export function RazonSocialCard({
  empresa,
  tiendas,
  puedeEditar,
}: {
  empresa: RazonSocialData;
  /** Nombres de las tiendas que pertenecen a esta empresa. */
  tiendas: string[];
  puedeEditar: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const [state, eliminar, eliminando] = useActionState<ActionState, FormData>(eliminarRazonSocial, {});
  const domicilio = [empresa.direccion, empresa.comuna].filter(Boolean).join(", ");
  const dato = "text-sm text-slate-600";
  const rotulo = "text-xs font-bold uppercase tracking-wider text-slate-400";

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-navy-950">{empresa.razonSocial}</h2>
          <p className="font-mono text-sm text-slate-600">RUT {formatearRut(empresa.rut)}</p>
        </div>
        {puedeEditar && (
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditando(true)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-electric-500 hover:text-electric-600">
              Editar
            </button>
            {tiendas.length === 0 && (
              <form
                action={eliminar}
                onSubmit={(e) => {
                  if (!window.confirm(`¿Eliminar la razón social ${empresa.razonSocial}?`)) e.preventDefault();
                }}
              >
                <input type="hidden" name="id" value={empresa.id} />
                <button type="submit" disabled={eliminando} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-fenix-500 hover:text-fenix-600 disabled:opacity-50">
                  Eliminar
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <dt className={rotulo}>Giro y domicilio</dt>
          <dd className={dato}>{empresa.giro ?? <span className="text-slate-400">Sin giro</span>}</dd>
          <dd className={dato}>{domicilio || <span className="text-slate-400">Sin dirección</span>}</dd>
        </div>
        <div>
          <dt className={rotulo}>Representante legal</dt>
          <dd className={dato}>{empresa.representanteNombre ?? <span className="text-slate-400">Sin registrar</span>}</dd>
          {empresa.representanteRut && <dd className="font-mono text-sm text-slate-500">{formatearRut(empresa.representanteRut)}</dd>}
        </div>
        <div>
          <dt className={rotulo}>Tiendas</dt>
          {tiendas.length > 0 ? (
            <dd className="mt-1 flex flex-wrap gap-1.5">
              {tiendas.map((t) => (
                <span key={t} className="rounded-full bg-electric-50 px-2.5 py-0.5 text-xs font-bold text-electric-600">{t}</span>
              ))}
            </dd>
          ) : (
            <dd className="text-sm text-slate-400">Ninguna todavía. Asígnala en Locales.</dd>
          )}
        </div>
      </dl>

      {state.error && <p role="alert" className="mt-3 text-sm font-semibold text-fenix-600">{state.error}</p>}
      {editando && <ModalFormulario empresa={empresa} onClose={() => setEditando(false)} />}
    </article>
  );
}
