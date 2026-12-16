"use client";

import { useActionState, useCallback, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { editarUsuario, resetPassword, type ActionState } from "../actions";
import { ROLES_OPCIONES, SIN_LOCAL } from "../roles";
import type { UsuarioItem } from "./UsuariosList";

interface LocalOption {
  id: string;
  nombre: string;
}

const input =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-navy-950 outline-none transition focus:border-electric-500 disabled:bg-cloud disabled:text-slate-400";
const etiqueta = "mb-1 block text-sm font-semibold text-slate-700";

/** Sin caracteres que se confunden al dictarla o leerla (0/O, 1/l/I). */
const ALFABETO = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

function claveTemporal(largo = 10): string {
  const azar = crypto.getRandomValues(new Uint32Array(largo));
  return Array.from(azar, (n) => ALFABETO[n % ALFABETO.length]).join("");
}

function Mensaje({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-sm font-semibold text-fenix-600">{state.error}</p>;
  if (state.ok) return <p role="status" className="text-sm font-semibold text-[#4d7c0f]">✅ {state.ok}</p>;
  return null;
}

export function EditarUsuarioModal({
  usuario,
  locales,
  esUnoMismo,
  puedeTocarAdmins,
  onClose,
}: {
  usuario: UsuarioItem;
  locales: LocalOption[];
  /** El usuario logueado: no puede cambiarse el rol */
  esUnoMismo: boolean;
  /** Solo un Administrador ve y asigna el rol Administrador */
  puedeTocarAdmins: boolean;
  onClose: () => void;
}) {
  const [rol, setRol] = useState(usuario.rol);
  const [sucio, setSucio] = useState(false);
  const [clave, setClave] = useState("");
  const [copiada, setCopiada] = useState(false);

  const [estDatos, guardarDatos, guardando] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const res = await editarUsuario(prev, fd);
    if (res.ok) setSucio(false);
    return res;
  }, {});
  const [estClave, guardarClave, cambiando] = useActionState(resetPassword, {});

  const cerrar = useCallback(() => {
    if ((sucio || (clave && !estClave.ok)) && !window.confirm("Hay cambios sin guardar. ¿Cerrar de todas formas?")) return;
    onClose();
  }, [sucio, clave, estClave.ok, onClose]);

  const requiereLocal = !SIN_LOCAL.includes(rol);
  const roles = ROLES_OPCIONES.filter((r) => puedeTocarAdmins || r.valor !== "ADMINISTRADOR");

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(clave);
      setCopiada(true);
      setTimeout(() => setCopiada(false), 2000);
    } catch {
      /* sin permiso de portapapeles: la clave igual está a la vista para copiarla a mano */
    }
  };

  return (
    <Modal titulo={`Editar · ${usuario.nombre}`} descripcion={usuario.email} onClose={cerrar}>
      <div className="space-y-6">
        {/* ── Datos ── */}
        <form action={guardarDatos} onChange={() => setSucio(true)} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="id" value={usuario.id} />
          <h3 className="text-sm font-black uppercase tracking-wider text-slate-500 sm:col-span-2">Datos</h3>
          <div>
            <label htmlFor="e-nombre" className={etiqueta}>Nombre *</label>
            <input id="e-nombre" name="nombre" required maxLength={80} defaultValue={usuario.nombre} className={input} />
          </div>
          <div>
            <label htmlFor="e-email" className={etiqueta}>Correo *</label>
            <input id="e-email" name="email" type="email" required defaultValue={usuario.email} className={input} />
          </div>
          <div>
            <label htmlFor="e-rol" className={etiqueta}>Rol *</label>
            {/* Un select deshabilitado no se envía: el rol propio viaja en un hidden */}
            {esUnoMismo && <input type="hidden" name="rol" value={rol} />}
            <select
              id="e-rol"
              name={esUnoMismo ? undefined : "rol"}
              value={rol}
              disabled={esUnoMismo}
              onChange={(e) => setRol(e.target.value)}
              className={input}
            >
              {roles.map((r) => (
                <option key={r.valor} value={r.valor}>{r.label}</option>
              ))}
            </select>
            {esUnoMismo && <p className="mt-1 text-xs text-slate-500">No puedes cambiar tu propio rol.</p>}
          </div>
          <div>
            <label htmlFor="e-local" className={etiqueta}>Local {requiereLocal ? "*" : "(no aplica)"}</label>
            <select
              id="e-local"
              name="localId"
              defaultValue={usuario.localId ?? ""}
              required={requiereLocal}
              disabled={!requiereLocal}
              className={input}
            >
              <option value="">— Sin local —</option>
              {locales.map((l) => (
                <option key={l.id} value={l.id}>{l.nombre}</option>
              ))}
            </select>
          </div>
          {rol !== usuario.rol && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-[#92400e] sm:col-span-2">
              Al guardar, {usuario.nombre} verá el menú y los permisos de <b>{ROLES_OPCIONES.find((r) => r.valor === rol)?.label}</b> desde su próxima acción en el sistema.
            </p>
          )}
          <div className="space-y-2 sm:col-span-2">
            <button
              type="submit"
              disabled={guardando}
              className="bg-flame h-11 w-full rounded-xl font-bold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {guardando ? "Guardando…" : "Guardar cambios"}
            </button>
            <Mensaje state={estDatos} />
          </div>
        </form>

        {/* ── Contraseña ── */}
        <form action={guardarClave} className="space-y-3 border-t border-slate-200 pt-5">
          <input type="hidden" name="id" value={usuario.id} />
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-slate-500">Restablecer contraseña</h3>
            <p className="mt-1 text-xs text-slate-500">
              Genera una contraseña temporal, cópiala y entrégasela a {usuario.nombre} por un canal privado. La anterior deja de servir al guardar.
            </p>
          </div>
          <div className="flex gap-2">
            <label htmlFor="e-clave" className="sr-only">Nueva contraseña</label>
            <input
              id="e-clave"
              name="password"
              type="text"
              autoComplete="new-password"
              spellCheck={false}
              minLength={8}
              maxLength={72}
              required
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className={`${input} font-mono`}
            />
            <button
              type="button"
              onClick={() => {
                setClave(claveTemporal());
                setCopiada(false);
              }}
              className="h-11 shrink-0 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition hover:border-electric-500 hover:text-electric-600"
            >
              Generar
            </button>
            <button
              type="button"
              onClick={copiar}
              disabled={!clave}
              className="h-11 shrink-0 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition hover:border-electric-500 hover:text-electric-600 disabled:opacity-40"
            >
              {copiada ? "Copiada ✓" : "Copiar"}
            </button>
          </div>
          <button
            type="submit"
            disabled={cambiando || clave.length < 8}
            className="h-11 w-full rounded-xl border-2 border-navy-950 font-bold text-navy-950 transition hover:bg-navy-950 hover:text-white disabled:opacity-40"
          >
            {cambiando ? "Actualizando…" : "Cambiar contraseña"}
          </button>
          <Mensaje state={estClave} />
        </form>

        <button
          type="button"
          onClick={cerrar}
          className="h-11 w-full rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-600 transition hover:border-electric-500 hover:text-electric-600"
        >
          Cerrar
        </button>
      </div>
    </Modal>
  );
}
