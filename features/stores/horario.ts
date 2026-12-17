/**
 * Lee el horario de texto libre de un local ("Lun a Vie 9:00–18:30 · Sáb 9:30–14:00")
 * y dice si está abierto ahora en hora de Chile. Si el texto no se entiende, devuelve
 * null y la portada simplemente no muestra el estado: nunca inventa un "Abierto".
 */

/** Día de la semana: 0 = domingo … 6 = sábado. */
type Dia = 0 | 1 | 2 | 3 | 4 | 5 | 6;

interface Tramo {
  abre: number; // minutos desde medianoche
  cierra: number;
}

export type Semana = Partial<Record<Dia, Tramo[]>>;

const DIAS: Record<string, Dia> = {
  dom: 0, domingo: 0, domingos: 0,
  lun: 1, lunes: 1,
  mar: 2, martes: 2,
  mie: 3, mier: 3, miercoles: 3,
  jue: 4, jueves: 4,
  vie: 5, viernes: 5,
  sab: 6, sabado: 6, sabados: 6,
};

const NOMBRE_CORTO = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

function sinTildes(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function minutos(h: string, m: string | undefined) {
  return Number(h) * 60 + Number(m ?? 0);
}

/** Interpreta el horario; null si no hay ningún tramo reconocible. */
export function parsearHorario(texto: string | null | undefined): Semana | null {
  if (!texto) return null;
  const semana: Semana = {};
  let alguno = false;

  // Cada tramo: "<días> <hh:mm>–<hh:mm>", separados por "·", ";", "/" o salto de línea.
  for (const parte of sinTildes(texto).split(/[·;/\n|]+/)) {
    const m = parte.match(
      /^\s*([a-z]+)\.?(?:\s*(?:a|-|–|al)\s*([a-z]+)\.?)?\s*:?\s*(\d{1,2})(?::(\d{2}))?\s*(?:hrs?\.?)?\s*(?:-|–|—|a)\s*(\d{1,2})(?::(\d{2}))?/,
    );
    if (!m) continue;
    const desde = DIAS[m[1]];
    const hasta = m[2] ? DIAS[m[2]] : desde;
    if (desde === undefined || hasta === undefined) continue;
    const tramo = { abre: minutos(m[3], m[4]), cierra: minutos(m[5], m[6]) };
    if (tramo.cierra <= tramo.abre || tramo.cierra > 24 * 60) continue;

    // Rango de días, dando la vuelta por el domingo si hace falta ("Sáb a Dom").
    let d = desde;
    for (let i = 0; i < 7; i++) {
      (semana[d] ??= []).push(tramo);
      if (d === hasta) break;
      d = ((d + 1) % 7) as Dia;
    }
    alguno = true;
  }
  return alguno ? semana : null;
}

function hhmm(min: number) {
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
}

/** Día y minuto actuales en Santiago, sin depender de la zona horaria del navegador. */
function ahoraEnChile(fecha: Date): { dia: Dia; min: number } {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(fecha);
  const get = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")) as Dia;
  return { dia, min: Number(get("hour")) * 60 + Number(get("minute")) };
}

export interface EstadoLocal {
  abierto: boolean;
  /** "Cierra a las 18:30" · "Abre hoy a las 9:00" · "Abre el lun a las 9:00" */
  detalle: string;
}

export function estadoLocal(semana: Semana, fecha = new Date()): EstadoLocal {
  const { dia, min } = ahoraEnChile(fecha);
  const hoy = [...(semana[dia] ?? [])].sort((a, b) => a.abre - b.abre);

  const actual = hoy.find((t) => min >= t.abre && min < t.cierra);
  if (actual) {
    const quedan = actual.cierra - min;
    return {
      abierto: true,
      detalle: quedan <= 30 ? `Cierra pronto (${hhmm(actual.cierra)})` : `Cierra a las ${hhmm(actual.cierra)}`,
    };
  }

  const masTarde = hoy.find((t) => t.abre > min);
  if (masTarde) return { abierto: false, detalle: `Abre hoy a las ${hhmm(masTarde.abre)}` };

  for (let i = 1; i <= 7; i++) {
    const d = ((dia + i) % 7) as Dia;
    const tramos = semana[d];
    if (tramos?.length) {
      const abre = Math.min(...tramos.map((t) => t.abre));
      const cuando = i === 1 ? "mañana" : `el ${NOMBRE_CORTO[d]}`;
      return { abierto: false, detalle: `Abre ${cuando} a las ${hhmm(abre)}` };
    }
  }
  return { abierto: false, detalle: "Cerrado" };
}
