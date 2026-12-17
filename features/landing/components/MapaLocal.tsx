"use client";

import { useState } from "react";

/**
 * Mapa "bajo demanda": el iframe de Google Maps pesa ~1 MB y abre conexiones a terceros;
 * con 3 locales eso volvía lenta la portada en el teléfono. Se muestra una vista previa
 * liviana y el mapa real solo se carga al tocarla.
 */
export function MapaLocal({ nombre, embed }: { nombre: string; embed: string }) {
  const [cargado, setCargado] = useState(false);

  if (cargado) {
    return (
      <iframe
        src={embed}
        title={`Mapa de ${nombre}`}
        referrerPolicy="no-referrer-when-downgrade"
        className="h-52 w-full border-0"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setCargado(true)}
      aria-label={`Ver mapa de ${nombre}`}
      className="group relative flex h-52 w-full items-center justify-center overflow-hidden bg-slate-200"
    >
      {/* Calles dibujadas: sugieren un mapa sin descargar nada */}
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full text-cloud" preserveAspectRatio="xMidYMid slice" viewBox="0 0 400 200">
        <g stroke="currentColor" strokeLinecap="round" fill="none" opacity="0.9">
          <path d="M-10 60 L410 35" strokeWidth="10" />
          <path d="M-10 150 L410 170" strokeWidth="7" />
          <path d="M90 -10 L120 210" strokeWidth="7" />
          <path d="M260 -10 L235 210" strokeWidth="10" />
          <path d="M340 -10 L370 210" strokeWidth="5" />
          <path d="M-10 105 L410 110" strokeWidth="4" />
        </g>
        <path d="M150 70 h60 v30 h-60z M285 120 h45 v35 h-45z" fill="#7cb518" opacity="0.18" />
      </svg>
      <span className="relative flex flex-col items-center gap-2">
        <svg width="34" height="44" viewBox="0 0 24 32" aria-hidden="true" className="drop-shadow transition group-hover:-translate-y-0.5">
          <path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.4 12 32 12 32s12-11.6 12-20.3C24 5.2 18.6 0 12 0Z" fill="#e8332a" />
          <circle cx="12" cy="11.5" r="4.5" fill="#fff" />
        </svg>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-navy-950 shadow-sm transition group-hover:text-electric-600">
          Ver mapa
        </span>
      </span>
    </button>
  );
}
