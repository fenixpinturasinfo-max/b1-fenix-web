/**
 * Subida de fotos de producto a Google Drive, en nombre de la cuenta de Fénix.
 *
 * No usa el SDK de Google (pesa ~10 MB y no aporta nada acá): son dos llamadas HTTP.
 *
 *   1. Con el refresh token (autorizado una sola vez con `npm run drive:autorizar`) se
 *      pide un access token de corta vida a oauth2.googleapis.com.
 *   2. Se sube el archivo con `uploadType=multipart` dentro de la carpeta Inventario.
 *
 * Como la carpeta está compartida como "Cualquier persona con el enlace", el archivo
 * hereda el permiso; igual se fija explícitamente (idempotente) por si alguien cambia
 * el permiso de la carpeta más adelante: la foto del catálogo tiene que seguir visible.
 *
 * Variables de entorno (ver .env.example):
 *   GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN,
 *   GOOGLE_DRIVE_FOLDER_ID           carpeta Inventario (fotos de producto)
 *   GOOGLE_DRIVE_BANNERS_FOLDER_ID   carpeta Banners (opcional; sin ella no se suben banners)
 *   GOOGLE_DRIVE_VIDEOS_FOLDER_ID    carpeta Banners/Videos (opcional; videos de fondo)
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name";
const FILES_URL = "https://www.googleapis.com/drive/v3/files";

/** Alcance pedido al autorizar: acceso completo al Drive de la cuenta que autoriza. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

interface ConfigDrive {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  folderId: string;
}

/** Carpeta de destino: fotos de producto o banners de la tienda, cada una por su lado. */
export type CarpetaDrive = "inventario" | "banners" | "videos";

function leerConfig(carpeta: CarpetaDrive = "inventario"): ConfigDrive | null {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_DRIVE_REFRESH_TOKEN;
  const folderId =
    carpeta === "banners"
      ? process.env.GOOGLE_DRIVE_BANNERS_FOLDER_ID
      : carpeta === "videos"
        ? process.env.GOOGLE_DRIVE_VIDEOS_FOLDER_ID
        : process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (!clientId || !clientSecret || !refreshToken || !folderId) return null;
  return { clientId, clientSecret, refreshToken, folderId };
}

/** `true` si las cuatro variables están definidas (para mostrar u ocultar el botón). */
export function driveConfigurado(carpeta: CarpetaDrive = "inventario"): boolean {
  return leerConfig(carpeta) !== null;
}

/** Access token de ~1 hora. Se pide en cada subida: es una llamada barata y evita cachés con estado. */
async function accessToken(cfg: ConfigDrive): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const data = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    // `invalid_grant` = el refresh token fue revocado o caducó (app OAuth en modo "Prueba"
    // caduca a los 7 días): hay que volver a correr `npm run drive:autorizar`.
    throw new Error(`[drive] token: ${data.error ?? res.status} ${data.error_description ?? ""}`.trim());
  }
  return data.access_token;
}

export interface ArchivoSubido {
  id: string;
  nombre: string;
  /** Link canónico que se guarda en `Producto.imagen`. */
  url: string;
}

/**
 * Sube una imagen a la carpeta Inventario y la deja visible con enlace.
 * `bytes` ya viene reducido desde el navegador (máx. ~800 px), acá no se procesa.
 */
export async function subirImagenADrive(
  bytes: Uint8Array,
  nombre: string,
  mimeType: string,
  carpeta: CarpetaDrive = "inventario",
): Promise<ArchivoSubido> {
  const cfg = leerConfig(carpeta);
  if (!cfg) throw new Error("[drive] no configurado: faltan variables GOOGLE_DRIVE_*");

  const token = await accessToken(cfg);
  const boundary = `fenix-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const metadata = JSON.stringify({ name: nombre, parents: [cfg.folderId], mimeType });

  const enc = new TextEncoder();
  const head = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
  );
  const tail = enc.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0);
  body.set(bytes, head.length);
  body.set(tail, head.length + bytes.length);

  const res = await fetch(UPLOAD_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
      "Content-Length": String(body.length),
    },
    body,
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`[drive] subida: ${res.status} ${(await res.text()).slice(0, 300)}`);
  }
  const creado = (await res.json()) as { id: string; name: string };

  // Visible para cualquiera con el enlace. Si la carpeta ya lo da, Drive responde 200 igual.
  const perm = await fetch(`${FILES_URL}/${creado.id}/permissions?fields=id`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone" }),
    cache: "no-store",
  });
  if (!perm.ok) {
    // La foto quedó subida; si el permiso falló y la carpeta es pública igual se verá.
    console.error(`[drive] permiso público: ${perm.status} ${(await perm.text()).slice(0, 300)}`);
  }

  return { id: creado.id, nombre: creado.name, url: `https://drive.google.com/file/d/${creado.id}/view` };
}

// ─────────────────────────── Subida por partes (videos) ───────────────────────────
//
// Un video de 10-20 MB no cabe en un solo envío al servidor (Vercel corta en 4,5 MB), así
// que se usa la subida "reanudable" de Drive: el servidor abre una sesión y el navegador
// le manda el archivo en trozos de 3 MB, que el servidor reenvía a Drive uno por uno.

const RESUMABLE_URL = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,parents";

/** Abre una sesión de subida en la carpeta indicada y devuelve su URL (válida ~1 semana). */
export async function iniciarSubidaReanudable(
  nombre: string,
  mimeType: string,
  tamano: number,
  carpeta: CarpetaDrive,
): Promise<string> {
  const cfg = leerConfig(carpeta);
  if (!cfg) throw new Error("[drive] no configurado: faltan variables GOOGLE_DRIVE_*");
  const token = await accessToken(cfg);
  const res = await fetch(RESUMABLE_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mimeType,
      "X-Upload-Content-Length": String(tamano),
    },
    body: JSON.stringify({ name: nombre, parents: [cfg.folderId], mimeType }),
    cache: "no-store",
  });
  const sesion = res.headers.get("location");
  if (!res.ok || !sesion) {
    throw new Error(`[drive] sesión: ${res.status} ${(await res.text()).slice(0, 300)}`);
  }
  return sesion;
}

/**
 * `true` solo para URLs de sesión de subida de Drive. El servidor hace PUT a esta URL con
 * datos del navegador: sin este control serviría para hacer peticiones a cualquier sitio.
 */
export function esSesionDrive(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      u.hostname === "www.googleapis.com" &&
      u.pathname === "/upload/drive/v3/files" &&
      u.searchParams.get("uploadType") === "resumable" &&
      !!u.searchParams.get("upload_id")
    );
  } catch {
    return false;
  }
}

/**
 * Envía un trozo. Devuelve `null` si faltan trozos, o el id del archivo al terminar.
 * La sesión ya trae su autorización en la URL: no hace falta token.
 */
export async function subirTrozo(
  sesion: string,
  trozo: Uint8Array<ArrayBuffer>,
  inicio: number,
  total: number,
): Promise<string | null> {
  if (!esSesionDrive(sesion)) throw new Error("[drive] sesión inválida");
  const fin = inicio + trozo.length - 1;
  const res = await fetch(sesion, {
    method: "PUT",
    headers: {
      "Content-Length": String(trozo.length),
      "Content-Range": `bytes ${inicio}-${fin}/${total}`,
    },
    body: trozo,
    cache: "no-store",
    redirect: "manual",
  });
  if (res.status === 308) return null; // Drive guardó el trozo y espera el siguiente
  if (!res.ok) throw new Error(`[drive] trozo: ${res.status} ${(await res.text()).slice(0, 300)}`);
  const creado = (await res.json()) as { id: string };
  return creado.id;
}

/**
 * Deja el archivo visible con el enlace, pero solo si está en la carpeta indicada: así un
 * id pegado a mano no sirve para publicar cualquier archivo del Drive de Fenix.
 */
export async function publicarArchivoDeCarpeta(id: string, carpeta: CarpetaDrive): Promise<string> {
  const cfg = leerConfig(carpeta);
  if (!cfg) throw new Error("[drive] no configurado: faltan variables GOOGLE_DRIVE_*");
  if (!/^[\w-]{10,}$/.test(id)) throw new Error("[drive] id inválido");
  const token = await accessToken(cfg);

  const info = await fetch(`${FILES_URL}/${id}?fields=id,parents,mimeType`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!info.ok) throw new Error(`[drive] archivo: ${info.status}`);
  const datos = (await info.json()) as { parents?: string[] };
  if (!datos.parents?.includes(cfg.folderId)) throw new Error("[drive] el archivo no está en la carpeta");

  const perm = await fetch(`${FILES_URL}/${id}/permissions?fields=id`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone" }),
    cache: "no-store",
  });
  if (!perm.ok) console.error(`[drive] permiso público: ${perm.status} ${(await perm.text()).slice(0, 300)}`);
  return `https://drive.google.com/file/d/${id}/view`;
}
