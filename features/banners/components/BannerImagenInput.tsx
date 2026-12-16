"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { subirImagenBanner } from "../actions";
import { esLinkCarpetaDrive, MENSAJE_LINK_CARPETA, urlImagenProducto } from "@/lib/imagen-producto";

const CALIDAD_JPEG = 0.85;

/** Reduce en el navegador: una foto de 6 MB queda en ~300 KB antes de viajar. */
async function reducir(archivo: File, ladoMax: number): Promise<File> {
  const bitmap = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const escala = Math.min(1, ladoMax / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const esPng = archivo.type === "image/png";
  const tipo = esPng ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, tipo, esPng ? undefined : CALIDAD_JPEG));
  if (!blob) throw new Error("canvas");
  return new File([blob], archivo.name.replace(/\.[^.]+$/, "") + (esPng ? ".png" : ".jpg"), { type: tipo });
}

/**
 * Imagen de un banner: link pegado o subida a la carpeta Banners de Drive.
 * Controlado desde afuera (`valor`/`onChange`) para que la vista previa lo vea al instante.
 */
export function BannerImagenInput({
  name,
  valor,
  onChange,
  ladoMax,
  medida,
  subidaDisponible,
  opcional,
}: {
  name: string;
  valor: string;
  onChange: (v: string) => void;
  ladoMax: number;
  /** Tamaño recomendado, para el texto de ayuda: "1920 × 720". */
  medida: string;
  subidaDisponible: boolean;
  opcional?: string;
}) {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rota, setRota] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const esCarpeta = esLinkCarpetaDrive(valor);
  const preview = esCarpeta ? null : urlImagenProducto(valor, 480);

  const onArchivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setError(null);
    setSubiendo(true);
    try {
      let reducido: File;
      try {
        reducido = await reducir(archivo, ladoMax);
      } catch {
        setError("No se pudo leer la imagen. Usa JPG o PNG (HEIC de iPhone no sirve).");
        return;
      }
      const fd = new FormData();
      fd.append("archivo", reducido);
      const res = await subirImagenBanner(fd);
      if (res.error || !res.url) {
        setError(res.error ?? "No se pudo subir la imagen.");
        return;
      }
      onChange(res.url);
      setRota(false);
    } finally {
      setSubiendo(false);
      if (ref.current) ref.current.value = "";
    }
  };

  return (
    <div className="flex gap-3">
      <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-cloud text-[11px] text-slate-400">
        {preview && !rota ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" referrerPolicy="no-referrer" onError={() => setRota(true)} className="h-full w-full object-cover" />
        ) : (
          <span className="px-2 text-center">{esCarpeta ? "Es la carpeta" : preview ? "No carga" : "Sin imagen"}</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <input
          name={name}
          value={valor}
          onChange={(e) => {
            onChange(e.target.value);
            setRota(false);
          }}
          placeholder={opcional ?? "Link de Drive o /gallery/…"}
          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-navy-950 outline-none focus:border-electric-500"
        />
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {subidaDisponible && (
            <>
              <input
                ref={ref}
                id={`up-${name}`}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={onArchivo}
                disabled={subiendo}
                className="hidden"
              />
              <label
                htmlFor={`up-${name}`}
                className={`inline-flex h-8 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-navy-950 transition hover:border-electric-500 ${
                  subiendo ? "pointer-events-none opacity-60" : ""
                }`}
              >
                {subiendo ? "Subiendo…" : valor ? "Reemplazar" : "Subir imagen"}
              </label>
            </>
          )}
          <span>Recomendado {medida} px · JPG o PNG</span>
        </div>
        {esCarpeta && <p className="text-xs text-fenix-600">{MENSAJE_LINK_CARPETA}</p>}
        {error && <p className="text-xs text-fenix-600">{error}</p>}
      </div>
    </div>
  );
}
