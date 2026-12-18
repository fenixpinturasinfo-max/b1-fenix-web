"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { guardarBanner, type ActionState } from "../actions";
import type { BannerAdmin, BannerPublico } from "../queries";
import { destinoValido, LARGO, TIPO_INFO, type TipoBanner } from "../reglas";
import { BannerImagenInput } from "./BannerImagenInput";
import { BannerVideoInput } from "./BannerVideoInput";
import { urlVideoReproducible } from "@/lib/video-banner";
import { BannerRotator } from "@/features/landing/components/BannerRotator";
import { LINEA_INFO, LINEAS, type Linea } from "@/lib/linea";
import { urlImagenProducto } from "@/lib/imagen-producto";
import { formatCLP } from "@/lib/format";

export interface ProductoElegible {
  id: string;
  sku: string;
  nombre: string;
  marca: string;
  precioVenta: number;
  precioAnterior: number | null;
  imagen: string | null;
  stock: number;
}

const input =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-navy-950 outline-none transition focus:border-electric-500";
const etiquetaCls = "mb-1 flex items-baseline justify-between text-sm font-semibold text-slate-700";

function Contador({ n, max }: { n: number; max: number }) {
  return <span className={`text-xs font-normal ${n > max ? "text-fenix-600" : "text-slate-400"}`}>{n}/{max}</span>;
}

/**
 * Crear o editar un banner. La vista previa a la derecha usa el mismo componente que la
 * tienda: lo que se ve acá es lo que va a ver el cliente.
 */
export function BannerForm({
  banner,
  productos,
  subidaDisponible,
  subidaVideoDisponible,
  ofertas,
  onGuardado,
  onCancelar,
}: {
  banner?: BannerAdmin;
  productos: ProductoElegible[];
  subidaDisponible: boolean;
  /** Carpeta Banners/Videos de Drive configurada: muestra "Subir video". */
  subidaVideoDisponible: boolean;
  ofertas: boolean;
  onGuardado: (msg: string) => void;
  onCancelar: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(guardarBanner, {});
  const [tipo, setTipo] = useState<TipoBanner>(banner?.tipo ?? "PROMOCION");
  const [linea, setLinea] = useState<Linea>(banner?.linea ?? "AUTOMOTRIZ");
  const [productoId, setProductoId] = useState(banner?.productoId ?? "");
  const [busqueda, setBusqueda] = useState("");
  const [etiqueta, setEtiqueta] = useState(banner?.etiqueta ?? "");
  const [titulo, setTitulo] = useState(banner?.titulo ?? "");
  const [bajada, setBajada] = useState(banner?.bajada ?? "");
  const [imagen, setImagen] = useState(banner?.imagen ?? "");
  const [imagenMovil, setImagenMovil] = useState(banner?.imagenMovil ?? "");
  const [conVideo, setConVideo] = useState(!!banner?.video);
  const [video, setVideo] = useState(banner?.video ?? "");
  const [ctaTexto, setCtaTexto] = useState(banner?.ctaTexto ?? "");
  const [ctaUrl, setCtaUrl] = useState(banner?.ctaUrl ?? "");

  useEffect(() => {
    if (state.ok) onGuardado(state.ok);
  }, [state, onGuardado]);

  const producto = productos.find((p) => p.id === productoId) ?? null;
  const coincidencias = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (q.length < 2) return [];
    return productos
      .filter((p) => `${p.nombre} ${p.sku} ${p.marca}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [busqueda, productos]);

  const destinoMal = tipo === "PROMOCION" && ctaUrl.trim() !== "" && !destinoValido(ctaUrl);
  // El banner de artículo muestra la foto del envase: ahí no va video de fondo.
  const usaVideo = conVideo && tipo !== "PRODUCTO";

  // Vista previa con la misma forma que recibe la tienda.
  const previa: BannerPublico = {
    id: "previa",
    tipo,
    etiqueta: etiqueta || null,
    titulo:
      titulo ||
      (tipo === "PRODUCTO" ? (producto?.nombre ?? "Elige un producto") : "Escribe el título del banner"),
    bajada: bajada || null,
    imagen: urlImagenProducto(imagen || (tipo === "PRODUCTO" ? producto?.imagen : null), 1280),
    imagenMovil: urlImagenProducto(imagenMovil, 900),
    video: usaVideo ? urlVideoReproducible(video) : null,
    cta:
      tipo === "LINEA"
        ? { texto: `Ver ${LINEA_INFO[linea].nombre.toLowerCase()}`, href: "#" }
        : tipo === "PROMOCION" && ctaTexto
          ? { texto: ctaTexto, href: "#" }
          : null,
    producto:
      tipo === "PRODUCTO" && producto
        ? {
            sku: producto.sku,
            slug: "",
            nombre: producto.nombre,
            marca: producto.marca,
            categoria: "",
            precioVenta: producto.precioVenta,
            precioAnterior: ofertas ? (producto.precioAnterior ?? undefined) : undefined,
          }
        : null,
  };

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {banner && <input type="hidden" name="id" value={banner.id} />}
      <input type="hidden" name="tipo" value={tipo} />

      <div className="space-y-5">
        {/* 1. Tipo */}
        <fieldset>
          <legend className="mb-2 text-sm font-bold text-navy-950">1. Tipo de banner</legend>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(TIPO_INFO) as TipoBanner[]).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tipo === t}
                onClick={() => setTipo(t)}
                className={`rounded-xl border p-3 text-left transition ${
                  tipo === t ? "border-electric-600 bg-electric-50 ring-2 ring-electric-600/30" : "border-slate-200 hover:border-electric-500"
                }`}
              >
                <span className="block text-sm font-bold text-navy-950">{TIPO_INFO[t].nombre}</span>
                <span className="mt-0.5 block text-xs leading-snug text-slate-500">{TIPO_INFO[t].ayuda}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {/* 2. Contenido */}
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-bold text-navy-950">2. Contenido</legend>

          {tipo === "LINEA" && (
            <div>
              <span className={etiquetaCls}>Línea</span>
              <div className="flex gap-2">
                {LINEAS.map((l) => (
                  <label
                    key={l}
                    className={`flex h-10 flex-1 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold transition ${
                      linea === l ? "border-navy-950 bg-navy-950 text-white" : "border-slate-300 text-slate-600"
                    }`}
                  >
                    <input type="radio" name="linea" value={l} checked={linea === l} onChange={() => setLinea(l)} className="sr-only" />
                    {LINEA_INFO[l].nombre}
                  </label>
                ))}
              </div>
            </div>
          )}

          {tipo === "PRODUCTO" && (
            <div>
              <input type="hidden" name="productoId" value={productoId} />
              <span className={etiquetaCls}>Producto</span>
              {producto ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-cloud/60 p-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-navy-950">{producto.nombre}</p>
                    <p className="text-xs text-slate-500">
                      {producto.sku} · {formatCLP(producto.precioVenta)}
                      {ofertas && producto.precioAnterior ? ` · antes ${formatCLP(producto.precioAnterior)}` : ""} ·{" "}
                      <span className={producto.stock === 0 ? "font-bold text-fenix-600" : ""}>
                        {producto.stock === 0 ? "sin stock: no se mostrará" : `stock ${producto.stock}`}
                      </span>
                    </p>
                  </div>
                  <button type="button" onClick={() => setProductoId("")} className="shrink-0 text-xs font-bold text-electric-600 hover:underline">
                    Cambiar
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <input
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    placeholder="🔍 Busca por nombre, SKU o marca…"
                    className={input}
                    autoComplete="off"
                  />
                  {coincidencias.length > 0 && (
                    <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-card">
                      {coincidencias.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setProductoId(p.id);
                              setBusqueda("");
                            }}
                            className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-cloud"
                          >
                            <span className="min-w-0 truncate">
                              <b className="text-navy-950">{p.nombre}</b> <span className="text-slate-400">{p.sku}</span>
                            </span>
                            <span className="shrink-0 tabular-nums text-slate-600">{formatCLP(p.precioVenta)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <p className="mt-1 text-xs text-slate-500">
                Nombre, precio y oferta se leen en vivo del catálogo. Si cambias el precio en Inventario, el banner cambia solo.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="b-etiqueta" className={etiquetaCls}>
              Etiqueta <span className="font-normal text-slate-400">(opcional)</span>
              <Contador n={etiqueta.length} max={LARGO.etiqueta} />
            </label>
            <input id="b-etiqueta" name="etiqueta" value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} maxLength={LARGO.etiqueta} placeholder="OFERTA, NUEVO, CYBER…" className={`${input} uppercase`} />
          </div>
          <div>
            <label htmlFor="b-titulo" className={etiquetaCls}>
              Título {tipo === "PRODUCTO" ? <span className="font-normal text-slate-400">(opcional: si no, el nombre del producto)</span> : "*"}
              <Contador n={titulo.length} max={LARGO.titulo} />
            </label>
            <input id="b-titulo" name="titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={LARGO.titulo} className={input} />
          </div>
          <div>
            <label htmlFor="b-bajada" className={etiquetaCls}>
              Bajada <span className="font-normal text-slate-400">(opcional)</span>
              <Contador n={bajada.length} max={LARGO.bajada} />
            </label>
            <textarea id="b-bajada" name="bajada" value={bajada} onChange={(e) => setBajada(e.target.value)} maxLength={LARGO.bajada} rows={2} className={`${input} h-auto py-2`} />
          </div>

          {tipo === "PROMOCION" && (
            <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr]">
              <div>
                <label htmlFor="b-cta" className={etiquetaCls}>
                  Texto del botón <Contador n={ctaTexto.length} max={LARGO.ctaTexto} />
                </label>
                <input id="b-cta" name="ctaTexto" value={ctaTexto} onChange={(e) => setCtaTexto(e.target.value)} maxLength={LARGO.ctaTexto} placeholder="Ver ofertas" className={input} />
              </div>
              <div>
                <label htmlFor="b-url" className={etiquetaCls}>Lleva a</label>
                <input id="b-url" name="ctaUrl" value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} placeholder="#ofertas · #linea-decorativa · /checkout" aria-invalid={destinoMal} className={`${input} ${destinoMal ? "border-fenix-600" : ""}`} />
                <p className={`mt-1 text-xs ${destinoMal ? "text-fenix-600" : "text-slate-500"}`}>
                  Una sección de la tienda (#ofertas, #linea-automotriz, #locales) o el WhatsApp de Fenix (https://wa.me/…).
                </p>
              </div>
            </div>
          )}
        </fieldset>

        {/* 3. Fondo */}
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-bold text-navy-950">3. Fondo</legend>

          {tipo !== "PRODUCTO" && (
            <div role="radiogroup" aria-label="Tipo de fondo" className="inline-flex rounded-xl border border-slate-300 p-1">
              {[
                { v: false, t: "🖼 Imagen" },
                { v: true, t: "🎬 Video" },
              ].map((o) => (
                <button
                  key={o.t}
                  type="button"
                  role="radio"
                  aria-checked={conVideo === o.v}
                  onClick={() => setConVideo(o.v)}
                  className={`h-9 rounded-lg px-4 text-sm font-semibold transition ${
                    conVideo === o.v ? "bg-navy-950 text-white" : "text-slate-600 hover:text-navy-950"
                  }`}
                >
                  {o.t}
                </button>
              ))}
            </div>
          )}

          {usaVideo ? (
            <div>
              <span className={etiquetaCls}>Video *</span>
              <BannerVideoInput valor={video} onChange={setVideo} subidaDisponible={subidaVideoDisponible} />
              <p className="mt-1 text-xs text-slate-500">
                Se reproduce sin sonido y en bucle detrás del texto. El banner dura lo que el video (8 a 20 segundos).
              </p>
            </div>
          ) : (
            // Sin video se guarda vacío: un banner que vuelve a "Imagen" no arrastra el video viejo.
            <input type="hidden" name="video" value="" />
          )}

          <div>
            <span className={etiquetaCls}>
              {usaVideo ? "Imagen de respaldo *" : "Escritorio"}{" "}
              {tipo === "PRODUCTO" ? <span className="font-normal text-slate-400">(opcional: si no, la foto del producto)</span> : usaVideo ? "" : "*"}
            </span>
            <BannerImagenInput name="imagen" valor={imagen} onChange={setImagen} ladoMax={1920} medida="1920 × 720" subidaDisponible={subidaDisponible} />
            {usaVideo && (
              <p className="mt-1 text-xs text-slate-500">
                Ideal: un cuadro del mismo video. Se ve mientras el video carga, con ahorro de datos o si el visitante pidió menos animación.
              </p>
            )}
          </div>
          <div>
            <span className={etiquetaCls}>Móvil <span className="font-normal text-slate-400">(opcional: vertical, se ve mejor en celulares)</span></span>
            <BannerImagenInput name="imagenMovil" valor={imagenMovil} onChange={setImagenMovil} ladoMax={1000} medida="800 × 1000" subidaDisponible={subidaDisponible} opcional="Opcional" />
          </div>
          <p className="text-xs text-slate-500">
            Deja el lado izquierdo despejado: ahí va el texto. Las imágenes se guardan en la carpeta Banners de Drive{usaVideo ? " y los videos en Banners/Videos" : ""}.
          </p>
        </fieldset>

        {/* 4. Publicación */}
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-bold text-navy-950">4. Publicación</legend>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="b-desde" className={etiquetaCls}>Desde <span className="font-normal text-slate-400">(opcional)</span></label>
              <input id="b-desde" type="date" name="desde" defaultValue={banner?.desde ?? ""} className={input} />
            </div>
            <div>
              <label htmlFor="b-hasta" className={etiquetaCls}>Hasta <span className="font-normal text-slate-400">(incluido)</span></label>
              <input id="b-hasta" type="date" name="hasta" defaultValue={banner?.hasta ?? ""} className={input} />
            </div>
          </div>
          <p className="text-xs text-slate-500">Sin fechas, el banner se muestra mientras esté activo. Con “Hasta”, se apaga solo al terminar ese día.</p>
          <label className="flex items-center gap-2 text-sm font-semibold text-navy-950">
            <input type="checkbox" name="activo" defaultChecked={banner?.activo ?? true} className="h-4 w-4" />
            Activo (se publica al guardar, dentro de sus fechas)
          </label>
        </fieldset>

        {state.error && <p role="alert" className="rounded-lg bg-fenix-600/10 px-3 py-2 text-sm font-semibold text-fenix-600">{state.error}</p>}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <button type="button" onClick={onCancelar} className="h-11 rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-600">
            Cancelar
          </button>
          <button type="submit" disabled={pending || destinoMal} className="bg-flame h-11 rounded-xl px-6 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-50">
            {pending ? "Guardando…" : banner ? "Guardar cambios" : "Guardar banner"}
          </button>
        </div>
      </div>

      {/* Vista previa: el componente real de la tienda, a escala */}
      <div className="lg:sticky lg:top-0 lg:self-start">
        <p className="mb-2 text-sm font-bold text-navy-950">Vista previa</p>
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="pointer-events-none origin-top-left" style={{ width: "200%", transform: "scale(0.5)", marginBottom: "-280px" }} aria-hidden="true" inert>
            <BannerRotator banners={[previa]} />
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">Así se verá en la portada (escritorio, a media escala).</p>
      </div>
    </form>
  );
}
