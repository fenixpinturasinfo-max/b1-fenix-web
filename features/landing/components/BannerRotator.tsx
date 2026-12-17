"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BannerPublico } from "@/features/banners/queries";
import { AddToCartButton } from "@/features/cart/components/AddToCartButton";
import { formatCLP } from "@/lib/format";

const CONSULTA_MOVIMIENTO = "(prefers-reduced-motion: reduce)";
const suscribirMovimiento = (cb: () => void) => {
  const mq = window.matchMedia(CONSULTA_MOVIMIENTO);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** Tiempo por banner. Lo justo para leer título + precio sin que el usuario espere. */
const MS_POR_BANNER = 8000;

const flecha =
  "flex h-11 w-11 items-center justify-center rounded-full bg-black/25 text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-black/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

function Chevron({ dir }: { dir: "izq" | "der" }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === "izq" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}

/**
 * Carrusel principal de la portada, alimentado por Configuración › Banners.
 *
 * Accesibilidad (WCAG 2.2.2): avanza solo, pero se detiene al pasar el mouse, al enfocar
 * con el teclado y con el botón Pausar; y no avanza nunca si el usuario pidió reducir
 * el movimiento en su sistema. Con un solo banner no hay flechas ni puntos.
 */
export function BannerRotator({ banners }: { banners: BannerPublico[] }) {
  const [actual, setActual] = useState(0);
  const [pausadoUsuario, setPausadoUsuario] = useState(false);
  const [enFoco, setEnFoco] = useState(false);
  // En el servidor se asume que sí (nada se mueve hasta saber la preferencia real).
  const reducirMovimiento = useSyncExternalStore(
    suscribirMovimiento,
    () => window.matchMedia(CONSULTA_MOVIMIENTO).matches,
    () => true,
  );
  const toqueX = useRef<number | null>(null);
  const n = banners.length;
  const varios = n > 1;

  const ir = useCallback((i: number) => setActual(((i % n) + n) % n), [n]);

  const corriendo = varios && !pausadoUsuario && !enFoco && !reducirMovimiento;
  useEffect(() => {
    if (!corriendo) return;
    const t = setTimeout(() => ir(actual + 1), MS_POR_BANNER);
    return () => clearTimeout(t);
  }, [corriendo, actual, ir]);

  const b = banners[actual];
  if (!b) return null;

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Promociones destacadas"
      className="relative overflow-hidden bg-navy-950"
      onMouseEnter={() => setEnFoco(true)}
      onMouseLeave={() => setEnFoco(false)}
      onFocus={() => setEnFoco(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setEnFoco(false);
      }}
      onKeyDown={(e) => {
        if (!varios) return;
        if (e.key === "ArrowLeft") ir(actual - 1);
        if (e.key === "ArrowRight") ir(actual + 1);
      }}
      onTouchStart={(e) => {
        toqueX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (toqueX.current === null || !varios) return;
        const dx = e.changedTouches[0].clientX - toqueX.current;
        if (Math.abs(dx) > 50) ir(actual + (dx < 0 ? 1 : -1));
        toqueX.current = null;
      }}
    >
      <div
        key={b.id}
        role="group"
        aria-roledescription="banner"
        aria-label={`${actual + 1} de ${n}: ${b.titulo}`}
        className="motion-safe:animate-[aparecer_.5s_ease-out] relative min-h-[460px] sm:min-h-[520px] lg:min-h-[560px]"
      >
        <Fondo banner={b} prioridad={actual === 0} />
        {/* Velo: el texto blanco sobre cualquier foto debe cumplir contraste AA */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-navy-950/90 via-navy-950/55 to-navy-950/10 sm:bg-gradient-to-r sm:from-navy-950/90 sm:via-navy-950/60 sm:to-transparent"
        />

        <div className="relative mx-auto flex min-h-[460px] max-w-7xl flex-col justify-end px-5 pb-20 pt-16 sm:min-h-[520px] sm:justify-center sm:px-8 sm:pb-16 lg:min-h-[560px]">
          <div className="max-w-xl text-white">
            {(b.etiqueta || b.producto?.precioAnterior) && (
              <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-black uppercase tracking-widest backdrop-blur">
                {b.etiqueta}
                {b.producto?.precioAnterior && (
                  <span className="rounded-full bg-fenix-600 px-2 py-0.5">
                    -{Math.round((1 - b.producto.precioVenta / b.producto.precioAnterior) * 100)}%
                  </span>
                )}
              </p>
            )}
            <h2 className="text-3xl font-black leading-tight tracking-tight sm:text-5xl">{b.titulo}</h2>
            {b.bajada && <p className="mt-3 text-base text-white/85 sm:text-lg">{b.bajada}</p>}

            {b.producto && (
              <p className="mt-4 flex items-baseline gap-3">
                <span className="text-3xl font-black tabular-nums sm:text-4xl">
                  {formatCLP(b.producto.precioVenta)}
                </span>
                {b.producto.precioAnterior && (
                  <span className="text-lg text-white/60 line-through tabular-nums">
                    {formatCLP(b.producto.precioAnterior)}
                  </span>
                )}
              </p>
            )}

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              {b.producto ? (
                <>
                  <div className="sm:w-56">
                    <AddToCartButton product={b.producto} />
                  </div>
                  <a
                    href="#ofertas"
                    className="flex h-11 items-center justify-center rounded-xl border-2 border-white/80 px-5 text-sm font-bold text-white transition hover:bg-white hover:text-navy-950"
                  >
                    Ver más productos
                  </a>
                </>
              ) : b.cta ? (
                <a
                  href={b.cta.href}
                  {...(b.cta.href.startsWith("https://") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="bg-flame flex h-12 items-center justify-center rounded-xl px-7 text-base font-bold text-white shadow-glow transition hover:opacity-90 sm:w-fit"
                >
                  {b.cta.texto}
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {varios && (
        <>
          {/* Controles agrupados abajo: a los lados tapaban el texto en pantallas medianas.
              Todos miden 44 px o más para tocarlos con el dedo. */}
          <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-1 sm:bottom-5">
            <button
              type="button"
              onClick={() => ir(actual - 1)}
              aria-label="Banner anterior"
              className={flecha}
            >
              <Chevron dir="izq" />
            </button>
            <div className="flex items-center">
              {banners.map((x, i) => (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => ir(i)}
                  aria-label={`Banner ${i + 1} de ${n}: ${x.titulo}`}
                  aria-current={i === actual}
                  className="flex h-11 w-7 items-center justify-center"
                >
                  <span
                    className={`block h-2.5 rounded-full transition-all ${
                      i === actual ? "w-6 bg-white" : "w-2.5 bg-white/45 hover:bg-white/70"
                    }`}
                  />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => ir(actual + 1)}
              aria-label="Banner siguiente"
              className={flecha}
            >
              <Chevron dir="der" />
            </button>
            {!reducirMovimiento && (
              <button
                type="button"
                onClick={() => setPausadoUsuario((p) => !p)}
                aria-label={pausadoUsuario ? "Reanudar rotación" : "Pausar rotación"}
                className="ml-2 flex h-11 items-center rounded-full bg-black/25 px-4 text-xs font-bold text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-black/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {pausadoUsuario ? "▶ Reanudar" : "❚❚ Pausar"}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Imagen de fondo. Las de Drive salen de su visor de miniaturas (ya redimensionadas),
 * así que se usa <img> y no next/image: no hay nada que optimizar y evita tener que
 * autorizar el dominio de Drive en la configuración de imágenes.
 */
function Fondo({ banner, prioridad }: { banner: BannerPublico; prioridad: boolean }) {
  const [rota, setRota] = useState(false);
  if (!banner.imagen || rota) {
    return <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-navy-950 via-[#093a66] to-fenix-600/60" />;
  }
  const esProducto = banner.tipo === "PRODUCTO" && !banner.imagenMovil;
  return (
    <picture>
      {banner.imagenMovil && <source media="(max-width: 639px)" srcSet={banner.imagenMovil} />}
      <img
        src={banner.imagen}
        alt=""
        referrerPolicy="no-referrer"
        fetchPriority={prioridad ? "high" : "auto"}
        loading={prioridad ? "eager" : "lazy"}
        onError={() => setRota(true)}
        className={
          esProducto
            ? // Foto de envase: a la derecha y completa, sobre el fondo de marca.
              "absolute bottom-0 right-0 h-3/5 w-full object-contain object-right-bottom p-6 sm:top-0 sm:h-full sm:w-1/2 sm:object-center sm:p-10"
            : "absolute inset-0 h-full w-full object-cover object-top sm:object-center"
        }
      />
    </picture>
  );
}
