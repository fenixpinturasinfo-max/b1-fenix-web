"use client";

import { useState } from "react";

const miles = new Intl.NumberFormat("es-CL");

/**
 * Campo de precio en pesos: muestra "$" y separador de miles mientras se escribe
 * ("$ 23.450"), pero al formulario viaja el número limpio ("23450") en un input oculto
 * con el `name` indicado. Así las Server Actions siguen recibiendo lo mismo que antes.
 */
export function PrecioInput({
  name,
  id,
  defaultValue,
  required = false,
  placeholder,
  onValor,
}: {
  name: string;
  id?: string;
  defaultValue?: number | null;
  required?: boolean;
  placeholder?: string;
  /** Avisa el valor numérico en cada cambio (null si está vacío). */
  onValor?: (valor: number | null) => void;
}) {
  const [digitos, setDigitos] = useState(
    defaultValue == null ? "" : String(Math.max(0, Math.trunc(defaultValue))),
  );

  return (
    <div className="flex h-11 w-full items-center rounded-xl border border-slate-300 bg-white px-3 transition focus-within:border-electric-500">
      <span aria-hidden="true" className="mr-1.5 text-sm font-semibold text-slate-400">
        $
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required={required}
        placeholder={placeholder}
        value={digitos === "" ? "" : miles.format(Number(digitos))}
        onChange={(e) => {
          // Solo dígitos: puntos, "$" o espacios pegados desde Excel se descartan.
          const d = e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 9);
          setDigitos(d);
          onValor?.(d === "" ? null : Number(d));
        }}
        className="w-full min-w-0 bg-transparent text-sm tabular-nums text-navy-950 outline-none placeholder:text-slate-400"
      />
      <input type="hidden" name={name} value={digitos} />
    </div>
  );
}
