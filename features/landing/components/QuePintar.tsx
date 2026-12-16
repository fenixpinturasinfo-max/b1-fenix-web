"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { ProductCard } from "@/features/catalog/components/ProductCard";
import type { Product } from "@/features/catalog/types";
import { LINEA_INFO, LINEAS, lineaDesdeSlug, type Linea } from "@/lib/linea";
import { buildQuoteUrl } from "@/lib/whatsapp";

/** Productos por carrusel: los más relevantes primero; el resto, en el catálogo completo. */
const MAX_EN_CARRUSEL = 24;
/** Chips de categoría por línea: las más pobladas. */
const MAX_CHIPS = 8;

const FONDO: Record<Linea, { imagen?: string; logo?: string; degradado: string; icono: string }> = {
  AUTOMOTRIZ: { imagen: "/gallery/trabajo-1.jpg", degradado: "from-navy-950 via-[#0b3b66] to-electric-600", icono: "🚗" },
  DECORATIVA: { logo: "/logo-fenix.png", degradado: "from-[#7c2d12] via-fenix-600 to-[#f59e0b]", icono: "🏠" },
};

/**
 * "¿Qué vas a pintar?": las dos líneas de la tienda lado a lado y, debajo, un carrusel
 * con los productos de la línea elegida.
 *
 * Las líneas son pestañas (no un carrusel): con dos opciones, esconder una es perderla.
 * El carrusel no avanza solo: un producto con precio que se mueve mientras lo lees se
 * pierde. Los banners de tipo Línea llegan acá con `#linea-automotriz` / `#linea-decorativa`.
 */
export function QuePintar({ products }: { products: Product[] }) {
  const [linea, setLinea] = useState<Linea>("AUTOMOTRIZ");
  const [categoria, setCategoria] = useState<string>("TODO");
  const pista = useRef<HTMLUListElement>(null);

  // Ancla desde un banner (o un link compartido): #linea-decorativa
  useEffect(() => {
    const leer = () => {
      const m = /^#linea-([\w-]+)$/.exec(window.location.hash);
      const l = m ? lineaDesdeSlug(m[1]) : null;
      if (l) {
        setLinea(l);
        setCategoria("TODO");
      }
    };
    leer();
    window.addEventListener("hashchange", leer);
    return () => window.removeEventListener("hashchange", leer);
  }, []);

  const porLinea = useMemo(() => {
    const m: Record<Linea, Product[]> = { AUTOMOTRIZ: [], DECORATIVA: [] };
    for (const p of products) if (p.linea) m[p.linea].push(p);
    return m;
  }, [products]);

  const delaLinea = porLinea[linea];
  const chips = useMemo(() => {
    const cuenta = new Map<string, { nombre: string; n: number }>();
    for (const p of delaLinea) {
      const c = cuenta.get(p.categoria) ?? { nombre: p.categoriaNombre ?? p.categoria, n: 0 };
      c.n++;
      cuenta.set(p.categoria, c);
    }
    return [...cuenta.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, MAX_CHIPS)
      .map(([slug, c]) => ({ slug, ...c }));
  }, [delaLinea]);

  const visibles = useMemo(() => {
    const base = categoria === "TODO" ? delaLinea : delaLinea.filter((p) => p.categoria === categoria);
    // Primero ofertas y destacados: es lo que la tienda quiere mostrar arriba.
    return [...base]
      .sort((a, b) => Number(!!b.precioAnterior) - Number(!!a.precioAnterior) || Number(!!b.destacado) - Number(!!a.destacado))
      .slice(0, MAX_EN_CARRUSEL);
  }, [delaLinea, categoria]);

  useEffect(() => {
    pista.current?.scrollTo({ left: 0 });
  }, [linea, categoria]);

  const desplazar = (dir: 1 | -1) => {
    const el = pista.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" });
  };

  const elegir = (l: Linea) => {
    setLinea(l);
    setCategoria("TODO");
  };

  return (
    <section className="relative py-14 sm:py-20">
      {/* Anclas de los banners: aterrizan en la sección y fijan la línea */}
      <span id="linea-automotriz" className="absolute top-0" aria-hidden="true" />
      <span id="linea-decorativa" className="absolute top-0" aria-hidden="true" />
      <Container>
        <SectionTitle id="lineas" kicker="Nuestras líneas" title="¿Qué vas a pintar?" />

        <div role="tablist" aria-label="Líneas de productos" className="grid gap-4 md:grid-cols-2">
          {LINEAS.map((l) => {
            const info = LINEA_INFO[l];
            const fondo = FONDO[l];
            const activa = l === linea;
            return (
              <button
                key={l}
                type="button"
                role="tab"
                id={`tab-${info.slug}`}
                aria-selected={activa}
                aria-controls="panel-linea"
                onClick={() => elegir(l)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                    const otra = LINEAS[(LINEAS.indexOf(l) + 1) % LINEAS.length];
                    elegir(otra);
                    document.getElementById(`tab-${LINEA_INFO[otra].slug}`)?.focus();
                  }
                }}
                className={`group relative flex min-h-36 overflow-hidden rounded-2xl text-left text-white transition sm:min-h-48 ${
                  activa ? "ring-4 ring-fenix-500 ring-offset-2" : "opacity-80 hover:opacity-100"
                }`}
              >
                <span aria-hidden="true" className={`absolute inset-0 bg-gradient-to-br ${fondo.degradado}`} />
                {fondo.imagen && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={fondo.imagen}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover opacity-40 transition group-hover:scale-105"
                  />
                )}
                <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-navy-950/80 to-transparent" />
                {fondo.logo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={fondo.logo}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    className="absolute right-4 top-1/2 h-24 w-24 -translate-y-1/2 rounded-full bg-white shadow-lg ring-4 ring-white/30 transition group-hover:scale-105 sm:right-7 sm:h-36 sm:w-36"
                  />
                )}
                <span className={`relative flex w-full flex-col justify-end gap-1 p-5 sm:p-7 ${fondo.logo ? "pr-32 sm:pr-48" : ""}`}>
                  <span aria-hidden="true" className="text-3xl">{fondo.icono}</span>
                  <span className="text-xl font-black sm:text-2xl">{info.nombre}</span>
                  <span className="text-sm text-white/85">{info.bajada}</span>
                  <span className="mt-2 text-xs font-bold uppercase tracking-wider text-white/90">
                    {porLinea[l].length > 0 ? `${porLinea[l].length} productos` : "Cotiza por WhatsApp"}
                    {activa ? " · viendo" : " →"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div id="panel-linea" role="tabpanel" aria-labelledby={`tab-${LINEA_INFO[linea].slug}`} className="mt-8">
          {delaLinea.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
              <p className="font-semibold text-navy-950">Estamos cargando la {LINEA_INFO[linea].nombre.toLowerCase()} a la tienda en línea</p>
              <p className="mt-1 text-sm text-slate-500">Mientras tanto, cuéntanos qué necesitas y te cotizamos al tiro.</p>
              <a
                href={buildQuoteUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-flame mt-4 inline-flex h-11 items-center rounded-xl px-6 text-sm font-bold text-white transition hover:opacity-90"
              >
                Cotizar por WhatsApp
              </a>
            </div>
          ) : (
            <>
              {chips.length > 1 && (
                <div className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                  {[{ slug: "TODO", nombre: "Todo", n: delaLinea.length }, ...chips].map((c) => (
                    <button
                      key={c.slug}
                      type="button"
                      onClick={() => setCategoria(c.slug)}
                      aria-pressed={categoria === c.slug}
                      className={`flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold capitalize transition ${
                        categoria === c.slug
                          ? "bg-navy-950 text-white"
                          : "border border-slate-300 bg-white text-slate-600 hover:border-electric-500"
                      }`}
                    >
                      {c.nombre.toLowerCase()}
                      <span className={`rounded-full px-1.5 text-xs ${categoria === c.slug ? "bg-white/20" : "bg-cloud"}`}>{c.n}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="relative">
                <ul
                  ref={pista}
                  aria-live="polite"
                  aria-label={`Productos de ${LINEA_INFO[linea].nombre}`}
                  className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-3 [scrollbar-width:none]"
                >
                  {visibles.map((p) => (
                    <li key={p.sku} className="w-[66%] shrink-0 snap-start sm:w-[40%] md:w-[30%] lg:w-[calc(25%-12px)]">
                      <ProductCard product={p} />
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => desplazar(-1)}
                  aria-label="Productos anteriores"
                  className="absolute -left-5 top-24 hidden h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-xl text-navy-950 shadow-card transition hover:border-electric-500 lg:flex"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => desplazar(1)}
                  aria-label="Más productos"
                  className="absolute -right-5 top-24 hidden h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-xl text-navy-950 shadow-card transition hover:border-electric-500 lg:flex"
                >
                  ›
                </button>
              </div>

              <div className="mt-4 text-center">
                <a href="#ofertas" className="inline-flex h-11 items-center rounded-xl border-2 border-navy-950 px-6 text-sm font-bold text-navy-950 transition hover:bg-navy-950 hover:text-white">
                  Ver todo el catálogo ({products.length})
                </a>
              </div>
            </>
          )}
        </div>
      </Container>
    </section>
  );
}
