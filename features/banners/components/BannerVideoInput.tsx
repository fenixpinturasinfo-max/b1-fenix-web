"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { iniciarSubidaVideo, subirTrozoVideo } from "../actions";
import { esLinkCarpetaDrive } from "@/lib/imagen-producto";
import { TIPOS_VIDEO, urlVideoReproducible, VIDEO_MAX_BYTES, VIDEO_MAX_MB, VIDEO_MAX_SEG } from "@/lib/video-banner";

/** Duración del archivo elegido, leída en el navegador antes de subir nada. */
function duracionDe(archivo: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(archivo);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      resolve(v.duration);
      URL.revokeObjectURL(url);
    };
    v.onerror = () => {
      resolve(NaN);
      URL.revokeObjectURL(url);
    };
    v.src = url;
  });
}

/**
 * Video de fondo de un banner: link pegado o subida a la carpeta Banners/Videos de Drive.
 * Controlado desde afuera (`valor`/`onChange`) para que la vista previa lo vea al instante.
 */
export function BannerVideoInput({
  valor,
  onChange,
  subidaDisponible,
}: {
  valor: string;
  onChange: (v: string) => void;
  subidaDisponible: boolean;
}) {
  const [progreso, setProgreso] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roto, setRoto] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const subiendo = progreso !== null;
  const esCarpeta = esLinkCarpetaDrive(valor);
  const preview = esCarpeta ? null : urlVideoReproducible(valor);

  const onArchivo = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    if (ref.current) ref.current.value = "";
    if (!archivo) return;
    setError(null);

    // Validaciones antes de subir: no tiene sentido mandar 25 MB para que el servidor los rechace.
    if (!(TIPOS_VIDEO as readonly string[]).includes(archivo.type)) {
      setError("Formato no soportado: usa un video MP4. Los .mov de iPhone se pueden exportar a MP4.");
      return;
    }
    if (archivo.size > VIDEO_MAX_BYTES) {
      setError(`Pesa ${(archivo.size / 1024 / 1024).toFixed(0)} MB; el máximo es ${VIDEO_MAX_MB} MB. Acórtalo o expórtalo en 1080p.`);
      return;
    }
    const seg = await duracionDe(archivo);
    if (!Number.isFinite(seg)) {
      setError("No se pudo leer el video. Prueba exportándolo como MP4 (H.264).");
      return;
    }
    if (seg > VIDEO_MAX_SEG) {
      setError(`Dura ${Math.round(seg)} segundos; el máximo es ${VIDEO_MAX_SEG}. Lo ideal son 5 a 20 segundos.`);
      return;
    }

    setProgreso(0);
    try {
      const inicio = await iniciarSubidaVideo({ tipo: archivo.type, tamano: archivo.size });
      if (inicio.error || !inicio.sesion || !inicio.trozo) {
        setError(inicio.error ?? "No se pudo iniciar la subida.");
        return;
      }
      for (let desde = 0; desde < archivo.size; desde += inicio.trozo) {
        const fd = new FormData();
        fd.append("sesion", inicio.sesion);
        fd.append("inicio", String(desde));
        fd.append("total", String(archivo.size));
        fd.append("trozo", archivo.slice(desde, desde + inicio.trozo));
        const r = await subirTrozoVideo(fd);
        if (r.error) {
          setError(r.error);
          return;
        }
        setProgreso(Math.min(100, Math.round(((desde + inicio.trozo) / archivo.size) * 100)));
        if (r.listo && r.url) {
          onChange(r.url);
          setRoto(false);
          return;
        }
      }
      setError("La subida no terminó. Intenta de nuevo.");
    } catch {
      setError("Se cortó la conexión durante la subida. Intenta de nuevo.");
    } finally {
      setProgreso(null);
    }
  };

  return (
    <div className="flex gap-3">
      <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-navy-950 text-[11px] text-slate-400">
        {preview && !roto ? (
          <video
            key={preview}
            src={preview}
            muted
            loop
            autoPlay
            playsInline
            preload="metadata"
            onError={() => setRoto(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="px-2 text-center">{esCarpeta ? "Es la carpeta" : preview ? "No carga" : "Sin video"}</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <input
          name="video"
          value={valor}
          onChange={(e) => {
            onChange(e.target.value);
            setRoto(false);
          }}
          disabled={subiendo}
          placeholder="Link del video en Drive o https://…/video.mp4"
          className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-navy-950 outline-none focus:border-electric-500 disabled:opacity-60"
        />
        {subiendo ? (
          <div role="status" aria-live="polite" className="space-y-1">
            <div className="h-2 overflow-hidden rounded-full bg-slate-200">
              <div className="bg-flame h-full rounded-full transition-all" style={{ width: `${Math.max(4, progreso)}%` }} />
            </div>
            <p className="text-xs text-slate-500">Subiendo video… {progreso}% — no cierres esta ventana.</p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {subidaDisponible && (
              <>
                <input ref={ref} id="up-video" type="file" accept="video/mp4,video/webm" onChange={onArchivo} className="hidden" />
                <label
                  htmlFor="up-video"
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-navy-950 transition hover:border-electric-500"
                >
                  {valor ? "Reemplazar video" : "Subir video"}
                </label>
              </>
            )}
            {valor && (
              <button type="button" onClick={() => onChange("")} className="font-semibold text-fenix-600 hover:underline">
                Quitar
              </button>
            )}
            <span>MP4 · máx. {VIDEO_MAX_MB} MB · 5 a 20 s · horizontal 1920 × 1080</span>
          </div>
        )}
        {esCarpeta && (
          <p className="text-xs text-fenix-600">
            Ese es el link de la carpeta. Abre el video en Drive → Compartir → Copiar enlace, y pega ese.
          </p>
        )}
        {roto && !esCarpeta && (
          <p className="text-xs text-fenix-600">
            El video no carga. Si es de Drive, revisa que esté compartido como “Cualquier persona con el enlace”.
          </p>
        )}
        {error && <p className="text-xs text-fenix-600">{error}</p>}
      </div>
    </div>
  );
}
