"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { ChipsFiltro } from "@/components/ui/lista";
import { tonoChip } from "@/components/ui/tonos";
import { cambiarActivoBanner, duplicarBanner, eliminarBanner, moverBanner } from "../actions";
import type { BannerAdmin } from "../queries";
import { ESTADO_INFO, MAX_RECOMENDADO_EN_VIVO, TIPO_INFO, type EstadoBanner } from "../reglas";
import { BannerForm, type ProductoElegible } from "./BannerForm";
import { LINEA_INFO } from "@/lib/linea";

type Filtro = "TODOS" | EstadoBanner;

const fecha = new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "2-digit", timeZone: "America/Santiago" });

function vigencia(b: BannerAdmin): string {
  if (!b.desdeMs && !b.hastaMs) return "Sin fecha";
  const d = b.desdeMs ? fecha.format(b.desdeMs) : "hoy";
  const h = b.hastaMs ? fecha.format(b.hastaMs - 1) : "sin término";
  return `${d} → ${h}`;
}

function descripcion(b: BannerAdmin): string {
  if (b.tipo === "PRODUCTO") return b.producto ? `${b.producto.nombre} · ${b.producto.sku}` : "Producto eliminado";
  if (b.tipo === "LINEA" && b.linea) return LINEA_INFO[b.linea].nombre;
  if (!b.ctaUrl) return "Sin botón";
  return `Botón: ${b.ctaTexto ?? "sin texto"} → ${destinoLegible(b.ctaUrl)}`;
}

/** La URL cruda de WhatsApp es ilegible (y larguísima): se muestra a dónde lleva. */
function destinoLegible(url: string): string {
  if (url.startsWith("https://wa.me/")) return "WhatsApp";
  if (url.startsWith("#")) return `sección ${url}`;
  return url;
}

export function BannersAdmin({
  banners,
  productos,
  escribe,
  subidaDisponible,
  subidaVideoDisponible,
  ofertas,
}: {
  banners: BannerAdmin[];
  productos: ProductoElegible[];
  escribe: boolean;
  subidaDisponible: boolean;
  subidaVideoDisponible: boolean;
  ofertas: boolean;
}) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<Filtro>("TODOS");
  const [editando, setEditando] = useState<BannerAdmin | "nuevo" | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; deshacer?: () => void; error?: boolean } | null>(null);
  const [pendiente, startTransition] = useTransition();

  // Menús ⋯ de cada fila: se cierran con un clic fuera, con Escape, o al abrir el de otra fila.
  useEffect(() => {
    const cerrar = (salvo?: Node | null) => {
      for (const d of document.querySelectorAll<HTMLDetailsElement>("details[data-menu-acciones][open]")) {
        if (!salvo || !d.contains(salvo)) d.open = false;
      }
    };
    const alPresionar = (e: PointerEvent) => cerrar(e.target as Node);
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar();
    };
    document.addEventListener("pointerdown", alPresionar);
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("pointerdown", alPresionar);
      document.removeEventListener("keydown", alTeclear);
    };
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.deshacer ? 6000 : 4000);
    return () => clearTimeout(t);
  }, [aviso]);

  const correr = (fn: () => Promise<{ ok?: string; error?: string }>, deshacer?: () => void) =>
    startTransition(async () => {
      const r = await fn();
      if (r.error) setAviso({ texto: r.error, error: true });
      else if (r.ok) setAviso({ texto: r.ok, deshacer });
      router.refresh();
    });

  const alternar = (b: BannerAdmin) =>
    correr(
      () => cambiarActivoBanner(b.id, !b.activo),
      () => correr(() => cambiarActivoBanner(b.id, b.activo)),
    );

  const onGuardado = useCallback(
    (msg: string) => {
      setEditando(null);
      setAviso({ texto: msg });
      router.refresh();
    },
    [router],
  );

  const cuenta = (e: EstadoBanner) => banners.filter((b) => b.estado === e).length;
  const enVivo = cuenta("EN_VIVO");
  const visibles = filtro === "TODOS" ? banners : banners.filter((b) => b.estado === filtro);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-navy-950">Banners de la tienda</h1>
          <p className="mt-1 max-w-2xl text-slate-500">
            El carrusel grande de la portada. Al guardar, el cambio se ve de inmediato en la tienda. El orden de
            esta lista es el orden de la rotación.
          </p>
        </div>
        <div className="flex gap-2">
          <a href="/" target="_blank" rel="noopener noreferrer" className="flex h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy-950 transition hover:border-electric-500">
            Ver tienda ↗
          </a>
          {escribe && (
            <button type="button" onClick={() => setEditando("nuevo")} className="bg-flame h-11 rounded-xl px-5 text-sm font-bold text-white transition hover:opacity-90">
              + Nuevo banner
            </button>
          )}
        </div>
      </div>

      {enVivo > MAX_RECOMENDADO_EN_VIVO && (
        <p className="rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-5 py-3 text-sm text-[#b45309]">
          <b>Hay {enVivo} banners en vivo.</b> Sobre {MAX_RECOMENDADO_EN_VIVO}, casi nadie alcanza a ver los últimos:
          da de baja los menos importantes.
        </p>
      )}
      {enVivo === 0 && banners.length > 0 && (
        <p className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm text-slate-600">
          No hay banners en vivo: la portada muestra la presentación fija de siempre.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <ChipsFiltro<Filtro>
          valor={filtro}
          onChange={setFiltro}
          opciones={[
            { valor: "TODOS", label: "Todos", n: banners.length },
            { valor: "EN_VIVO", label: "En vivo", n: enVivo },
            { valor: "PROGRAMADO", label: "Programados", n: cuenta("PROGRAMADO") },
            { valor: "INACTIVO", label: "Inactivos", n: cuenta("INACTIVO") },
            { valor: "VENCIDO", label: "Vencidos", n: cuenta("VENCIDO") },
          ]}
        />
      </div>

      {banners.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="font-semibold text-navy-950">Aún no hay banners</p>
          <p className="mt-1 text-sm text-slate-500">
            Crea el primero: una promoción, un producto destacado o la presentación de una línea.
          </p>
        </div>
      ) : visibles.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white px-6 py-8 text-center text-sm text-slate-500">
          Ningún banner en este estado.
        </p>
      ) : (
        <ul className={`divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white ${pendiente ? "opacity-70" : ""}`}>
          {visibles.map((b) => {
            const pos = banners.findIndex((x) => x.id === b.id);
            const est = ESTADO_INFO[b.estado];
            return (
              <li key={b.id} className="flex flex-wrap items-center gap-4 p-4 sm:flex-nowrap">
                {escribe && filtro === "TODOS" && (
                  <div className="flex flex-col">
                    <button type="button" disabled={pos === 0 || pendiente} onClick={() => correr(() => moverBanner(b.id, "arriba"))} aria-label={`Subir ${b.titulo ?? "banner"}`} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-cloud disabled:opacity-30">
                      ▲
                    </button>
                    <button type="button" disabled={pos === banners.length - 1 || pendiente} onClick={() => correr(() => moverBanner(b.id, "abajo"))} aria-label={`Bajar ${b.titulo ?? "banner"}`} className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-cloud disabled:opacity-30">
                      ▼
                    </button>
                  </div>
                )}
                <div className="relative flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-navy-950 text-xs text-white/60">
                  {b.miniatura ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={b.miniatura} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  ) : (
                    "Sin imagen"
                  )}
                  {b.video && (
                    <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      ▶ Video
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-navy-950">{b.titulo ?? b.producto?.nombre ?? "(sin título)"}</p>
                  <p className="truncate text-sm text-slate-500">
                    <span className="mr-2 rounded bg-cloud px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      {TIPO_INFO[b.tipo].nombre}
                    </span>
                    {descripcion(b)}
                  </p>
                  {b.avisos.length > 0 && <p className="mt-0.5 text-xs font-semibold text-[#b45309]">⚠ {b.avisos.join(" · ")}</p>}
                  <p className="mt-0.5 text-xs text-slate-400">Modificado {b.actualizado}</p>
                </div>
                <div className="w-32 shrink-0 text-sm text-slate-600">
                  <p className="tabular-nums">{vigencia(b)}</p>
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${tonoChip[est.tono]}`}>{est.nombre}</span>
                </div>
                {escribe && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={b.activo}
                      aria-label={b.activo ? "Dar de baja" : "Activar"}
                      title={b.activo ? "Dar de baja" : "Activar"}
                      disabled={pendiente}
                      onClick={() => alternar(b)}
                      className={`relative h-7 w-12 rounded-full transition ${b.activo ? "bg-[#4d7c0f]" : "bg-slate-300"}`}
                    >
                      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${b.activo ? "left-6" : "left-1"}`} />
                    </button>
                    <details data-menu-acciones className="relative">
                      <summary className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-lg text-lg text-slate-500 hover:bg-cloud" aria-label="Más acciones">
                        ⋯
                      </summary>
                      <div
                        // Elegir una opción cierra el menú (un <details> se queda abierto por sí solo)
                        onClick={(e) => {
                          const menu = e.currentTarget.closest("details");
                          if (menu) menu.open = false;
                        }}
                        className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-card"
                      >
                        <button type="button" onClick={() => setEditando(b)} className="block w-full px-4 py-2 text-left hover:bg-cloud">Editar</button>
                        <button type="button" onClick={() => correr(() => duplicarBanner(b.id))} className="block w-full px-4 py-2 text-left hover:bg-cloud">Duplicar</button>
                        <button
                          type="button"
                          disabled={b.activo}
                          title={b.activo ? "Primero dalo de baja" : undefined}
                          onClick={() => {
                            if (confirm(`¿Eliminar “${b.titulo ?? b.producto?.nombre ?? "este banner"}”? No se puede deshacer.`)) {
                              correr(() => eliminarBanner(b.id));
                            }
                          }}
                          className="block w-full px-4 py-2 text-left text-fenix-600 hover:bg-cloud disabled:cursor-not-allowed disabled:text-slate-300"
                        >
                          Eliminar
                        </button>
                      </div>
                    </details>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {aviso && (
        <div role="status" className={`fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-xl px-5 py-3 text-sm font-semibold text-white shadow-2xl ${aviso.error ? "bg-fenix-600" : "bg-navy-950"}`}>
          {aviso.texto}
          {aviso.deshacer && (
            <button
              type="button"
              onClick={() => {
                const fn = aviso.deshacer!;
                setAviso(null);
                fn();
              }}
              className="font-black text-lime-400 underline"
            >
              Deshacer
            </button>
          )}
        </div>
      )}

      {editando && (
        <Modal
          titulo={editando === "nuevo" ? "Nuevo banner" : "Editar banner"}
          descripcion="Los cambios se publican al guardar."
          ancho="max-w-6xl"
          onClose={() => setEditando(null)}
        >
          <BannerForm
            banner={editando === "nuevo" ? undefined : editando}
            productos={productos}
            subidaDisponible={subidaDisponible}
            subidaVideoDisponible={subidaVideoDisponible}
            ofertas={ofertas}
            onGuardado={onGuardado}
            onCancelar={() => setEditando(null)}
          />
        </Modal>
      )}
    </div>
  );
}
