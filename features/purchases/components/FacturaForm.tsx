"use client";

import { useActionState, useState } from "react";
import { facturarOC, type ActionState } from "../actions";
import { formatCLP } from "@/lib/format";
import { useEnvioUnico } from "@/lib/useEnvioUnico";

export interface LineaFacturable {
  lineaId: string;
  nombre: string;
  sku: string;
  pedida: number;
  recibida: number;
  costoOC: number;
}

type Modo = "recibido" | "directa";

const IVA = 0.19;

export function FacturaForm({ ocId, lineas }: { ocId: string; lineas: LineaFacturable[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(facturarOC, {});
  const unico = useEnvioUnico(pending);

  const hayPendientes = lineas.some((l) => l.pedida > l.recibida);
  const algoRecibido = lineas.some((l) => l.recibida > 0);
  // Por defecto, lo que de verdad pasó: si algo llegó, se factura eso; si no llegó nada,
  // la única forma es que la mercadería venga con la factura.
  const [modo, setModo] = useState<Modo>(algoRecibido ? "recibido" : "directa");
  const [precios, setPrecios] = useState<Record<string, string>>(
    () => Object.fromEntries(lineas.map((l) => [l.lineaId, String(l.costoOC)])),
  );
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());

  const cantidadDe = (l: LineaFacturable) => (!hayPendientes || modo === "directa" ? l.pedida : l.recibida);
  const precioDe = (l: LineaFacturable) => {
    const n = Number(precios[l.lineaId]);
    return Number.isInteger(n) && n >= 0 ? n : l.costoOC;
  };
  const facturadas = lineas.filter((l) => cantidadDe(l) > 0);
  const neto = facturadas.reduce((n, l) => n + cantidadDe(l) * precioDe(l), 0);
  const netoOC = facturadas.reduce((n, l) => n + cantidadDe(l) * l.costoOC, 0);
  const iva = Math.round(neto * IVA);
  const diferencia = neto - netoOC;
  const preciosInvalidos = lineas.some((l) => {
    const n = Number(precios[l.lineaId]);
    return precios[l.lineaId] === "" || !Number.isInteger(n) || n < 0;
  });

  // Solo viajan los precios corregidos: el resto lo toma el servidor de la OC
  const corregidos = Object.fromEntries(
    lineas.filter((l) => precioDe(l) !== l.costoOC).map((l) => [l.lineaId, precioDe(l)]),
  );

  return (
    <form action={action} onSubmit={unico} className="space-y-4">
      <input type="hidden" name="ocId" value={ocId} />
      <input type="hidden" name="precios" value={JSON.stringify(corregidos)} />
      {hayPendientes && <input type="hidden" name="modo" value={modo} />}

      {hayPendientes && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold text-slate-700">Falta mercadería por llegar. ¿Qué factura el proveedor?</legend>
          <label
            className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${
              algoRecibido ? "cursor-pointer" : "cursor-not-allowed opacity-50"
            } ${modo === "recibido" ? "border-electric-500 bg-electric-50" : "border-slate-300"}`}
          >
            <input
              type="radio"
              name="modo-ui"
              checked={modo === "recibido"}
              disabled={!algoRecibido}
              onChange={() => setModo("recibido")}
              className="mt-0.5 h-4 w-4 accent-[#0e518d]"
            />
            <span className="text-slate-700">
              <b>Facturar lo recibido:</b> la factura es solo por lo que ya llegó y el saldo pendiente se
              cierra (no se espera más de esta OC).
              {!algoRecibido && <span className="block text-xs">Aún no se ha recibido nada.</span>}
            </span>
          </label>
          <label
            className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm ${
              modo === "directa" ? "border-[#f59e0b] bg-[#f59e0b]/10" : "border-slate-300"
            }`}
          >
            <input
              type="radio"
              name="modo-ui"
              checked={modo === "directa"}
              onChange={() => setModo("directa")}
              className="mt-0.5 h-4 w-4 accent-[#0e518d]"
            />
            <span className="text-slate-700">
              <b>Recepción directa:</b> lo pendiente llega <u>junto con</u> la factura. Al registrarla, entra
              al stock y se recalcula el costo promedio. Úsalo solo si la mercadería está físicamente en el local.
            </span>
          </label>
        </fieldset>
      )}

      {/* Precios según la factura real */}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-cloud/60 text-left text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-3 py-2">Producto</th>
              <th className="px-3 py-2 text-center">Cant.</th>
              <th className="px-3 py-2 text-right">Precio OC</th>
              <th className="px-3 py-2 text-right">Precio factura (neto)</th>
              <th className="px-3 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {lineas.map((l) => {
              const cant = cantidadDe(l);
              const distinto = precioDe(l) !== l.costoOC;
              return (
                <tr key={l.lineaId} className={`border-t border-slate-100 ${cant === 0 ? "opacity-40" : ""}`}>
                  <td className="px-3 py-1.5">
                    <p className="font-semibold leading-tight text-navy-950">{l.nombre}</p>
                    <p className="text-xs text-slate-400">{l.sku}</p>
                  </td>
                  <td className="px-3 py-1.5 text-center tabular-nums">
                    {cant}
                    {hayPendientes && modo === "recibido" && l.pedida > l.recibida && (
                      <span className="block text-[11px] text-slate-400">de {l.pedida}</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{formatCLP(l.costoOC)}</td>
                  <td className="px-3 py-1.5 text-right">
                    <label htmlFor={`fp-${l.lineaId}`} className="sr-only">Precio factura de {l.nombre}</label>
                    <input
                      id={`fp-${l.lineaId}`}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={precios[l.lineaId]}
                      onChange={(e) => setPrecios((p) => ({ ...p, [l.lineaId]: e.target.value }))}
                      className={`h-9 w-28 rounded-lg border bg-white px-2 text-right tabular-nums outline-none focus:border-electric-500 ${
                        distinto ? "border-[#f59e0b] font-bold" : "border-slate-300"
                      }`}
                    />
                  </td>
                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-navy-950">
                    {formatCLP(cant * precioDe(l))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="fc-numero" className="mb-1 block text-sm font-semibold text-slate-700">
            N° factura del proveedor *
          </label>
          <input
            id="fc-numero"
            name="numero"
            required
            maxLength={40}
            placeholder="Ej: 45821"
            className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-navy-950 outline-none focus:border-electric-500"
          />
        </div>
        <div>
          <label htmlFor="fc-fecha" className="mb-1 block text-sm font-semibold text-slate-700">
            Fecha de emisión
          </label>
          <input
            id="fc-fecha"
            name="fechaEmision"
            type="date"
            max={hoy}
            defaultValue={hoy}
            className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-navy-950 outline-none focus:border-electric-500"
          />
        </div>
        <div className="flex flex-col justify-end text-sm">
          <p className="text-slate-500">Neto {formatCLP(neto)} · IVA {formatCLP(iva)}</p>
          <p className="text-lg font-black tabular-nums text-navy-950">Total {formatCLP(neto + iva)}</p>
          {diferencia !== 0 && (
            <p className="text-xs font-semibold text-[#b45309]">
              {diferencia > 0 ? "+" : "−"}
              {formatCLP(Math.abs(diferencia))} neto contra lo pactado en la OC
            </p>
          )}
        </div>
      </div>

      <button
        type="submit"
        disabled={pending || preciosInvalidos || facturadas.length === 0}
        className="bg-flame h-11 rounded-xl px-6 font-bold text-white transition hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "Registrando…" : "Registrar factura"}
      </button>
      {preciosInvalidos && (
        <p className="text-sm font-semibold text-fenix-600">Los precios deben ser enteros, sin decimales.</p>
      )}
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-fenix-600">{state.error}</p>
      )}
      {state.ok && (
        <p role="status" className="text-sm font-semibold text-[#4d7c0f]">✅ {state.ok}</p>
      )}
    </form>
  );
}
