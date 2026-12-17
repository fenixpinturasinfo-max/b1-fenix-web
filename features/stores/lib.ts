/** Utilidades para locales: URLs de mapa derivadas de la dirección. */

export interface LocalPublico {
  id: string;
  nombre: string;
  direccion: string;
  comuna: string;
  horario: string | null;
  /** Teléfono en formato internacional (+56…), o null si el local no lo informó. */
  telefono: string | null;
  mapsUrl: string;
  mapsEmbed: string;
}

export function toLocalPublico(l: {
  id: string;
  nombre: string;
  direccion: string;
  comuna: string;
  horario: string | null;
  telefono?: string | null;
}): LocalPublico {
  const q = encodeURIComponent(`${l.direccion}, ${l.comuna}, Chile`);
  return {
    id: l.id,
    nombre: l.nombre,
    direccion: l.direccion,
    comuna: l.comuna,
    horario: l.horario,
    telefono: l.telefono ?? null,
    mapsUrl: `https://www.google.com/maps/search/?api=1&query=${q}`,
    mapsEmbed: `https://maps.google.com/maps?q=${q}&z=16&output=embed`,
  };
}

/**
 * Lleva un teléfono chileno a formato internacional "+56XXXXXXXXX" (9 dígitos tras el 56).
 * Acepta espacios, guiones, paréntesis, con o sin +56. Devuelve null si no calza.
 */
export function normalizarTelefono(crudo: string): string | null {
  let d = crudo.replace(/[^\d]/g, "");
  if (d.startsWith("56") && d.length === 11) d = d.slice(2);
  if (d.length !== 9) return null;
  return `+56${d}`;
}

/** "+56912345678" → "+56 9 1234 5678"; "+56223456789" → "+56 2 2345 6789". */
export function telefonoLegible(tel: string): string {
  const d = tel.replace(/^\+56/, "");
  if (d.length !== 9) return tel;
  return `+56 ${d[0]} ${d.slice(1, 5)} ${d.slice(5)}`;
}
