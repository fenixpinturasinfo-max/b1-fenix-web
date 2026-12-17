"use client";

import { useMemo, useSyncExternalStore } from "react";
import { estadoLocal, parsearHorario } from "@/features/stores/horario";

// Un "reloj" por minuto compartido: la portada es estática (ISR), así que el estado
// se calcula en el navegador. En el servidor no se muestra nada (evita desajustes).
function suscribir(cb: () => void) {
  const id = setInterval(cb, 30_000);
  return () => clearInterval(id);
}
const minutoActual = () => Math.floor(Date.now() / 60_000);
const enServidor = () => null;

/** Insignia "Abierto · Cierra a las 18:30" / "Cerrado · Abre mañana a las 9:00". */
export function EstadoLocal({ horario }: { horario: string | null }) {
  const semana = useMemo(() => parsearHorario(horario), [horario]);
  const minuto = useSyncExternalStore(suscribir, minutoActual, enServidor);
  if (!semana || minuto === null) return null;

  const e = estadoLocal(semana, new Date(minuto * 60_000));
  return (
    <p className="flex items-center gap-2 text-sm">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
          e.abierto ? "bg-lime-400/15 text-[#4d7c0f]" : "bg-slate-100 text-slate-600"
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${e.abierto ? "bg-[#65a30d]" : "bg-slate-400"}`}
        />
        {e.abierto ? "Abierto ahora" : "Cerrado"}
      </span>
      <span className="text-slate-500">{e.detalle}</span>
    </p>
  );
}
