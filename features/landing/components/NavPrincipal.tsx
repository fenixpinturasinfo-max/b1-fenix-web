"use client";

import { useEffect, useRef, useState } from "react";
import { EstadoLocal } from "./EstadoLocal";

export interface LinkNav {
  href: string;
  label: string;
}

/** Lo mínimo de cada local para el panel "Locales" del menú. */
export interface LocalNav {
  id: string;
  nombre: string;
  direccion: string;
  comuna: string;
  horario: string | null;
  mapsUrl: string;
}

/** Alto del header fijo: una sección cuenta como "actual" cuando su título pasa bajo él. */
const ALTO_HEADER = 120;

/**
 * Sección en pantalla según el scroll: la última cuyo título ya pasó bajo el header.
 * Al llegar al final de la página gana la última (el footer "Contacto" es bajo y nunca
 * alcanzaría la línea).
 */
function useSeccionActual(ids: string[]) {
  const [actual, setActual] = useState<string | null>(null);
  const clave = ids.join(",");

  useEffect(() => {
    const lista = clave.split(",");
    let frame = 0;
    const medir = () => {
      frame = 0;
      const alFinal = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let encontrada: string | null = null;
      for (const id of lista) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= ALTO_HEADER + 40) encontrada = id;
      }
      if (alFinal && lista.length) encontrada = lista[lista.length - 1];
      setActual(encontrada);
    };
    const programar = () => {
      if (!frame) frame = requestAnimationFrame(medir);
    };
    programar();
    window.addEventListener("scroll", programar, { passive: true });
    window.addEventListener("resize", programar);
    return () => {
      window.removeEventListener("scroll", programar);
      window.removeEventListener("resize", programar);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [clave]);

  return actual;
}

const enlace =
  "relative flex h-16 items-center px-1 text-sm font-semibold transition after:absolute after:inset-x-1 after:bottom-3 after:h-0.5 after:origin-left after:rounded-full after:bg-fenix-600 after:transition-transform";

/** Menú principal de escritorio: enlaces a secciones + panel desplegable de locales. */
export function NavPrincipal({ links, locales }: { links: LinkNav[]; locales: LocalNav[] }) {
  const actual = useSeccionActual(links.map((l) => l.href.slice(1)));
  const [abierto, setAbierto] = useState(false);
  const contenedor = useRef<HTMLLIElement>(null);

  // Cierra el panel al hacer clic afuera o con Escape (devolviendo el foco al botón).
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAbierto(false);
        contenedor.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);

  return (
    <nav className="hidden lg:block" aria-label="Navegación principal">
      <ul className="flex items-center gap-6">
        {links.map((l) => {
          const esActual = actual === l.href.slice(1);
          const color = esActual ? "text-navy-950" : "text-slate-600 hover:text-navy-950";
          const linea = esActual ? "after:scale-x-100" : "after:scale-x-0 hover:after:scale-x-100";

          if (l.href === "#locales" && locales.length > 0) {
            return (
              <li key={l.href} ref={contenedor} className="relative">
                <button
                  type="button"
                  aria-expanded={abierto}
                  aria-controls="panel-locales"
                  onClick={() => setAbierto((v) => !v)}
                  className={`${enlace} ${color} ${abierto ? "after:scale-x-100" : linea} gap-1`}
                >
                  {l.label}
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className={`transition-transform ${abierto ? "rotate-180" : ""}`}
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                {abierto && (
                  <div
                    id="panel-locales"
                    className="absolute left-1/2 top-full z-50 w-[26rem] -translate-x-1/2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
                  >
                    <ul>
                      {locales.map((loc) => (
                        <li key={loc.id} className="rounded-xl p-3 transition hover:bg-cloud">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-bold text-navy-950">{loc.nombre}</p>
                              <p className="truncate text-sm text-slate-500">
                                {loc.direccion}, {loc.comuna}
                              </p>
                            </div>
                            <a
                              href={loc.mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-electric-600 hover:underline"
                            >
                              Cómo llegar
                            </a>
                          </div>
                          <div className="mt-1.5">
                            <EstadoLocal horario={loc.horario} />
                          </div>
                        </li>
                      ))}
                    </ul>
                    <a
                      href="#locales"
                      onClick={() => setAbierto(false)}
                      className="mt-1 flex h-11 items-center justify-center rounded-xl bg-cloud text-sm font-bold text-navy-950 transition hover:bg-electric-50"
                    >
                      Ver mapas y horarios →
                    </a>
                  </div>
                )}
              </li>
            );
          }

          return (
            <li key={l.href}>
              <a
                href={l.href}
                aria-current={esActual ? "location" : undefined}
                className={`${enlace} ${color} ${linea}`}
              >
                {l.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
