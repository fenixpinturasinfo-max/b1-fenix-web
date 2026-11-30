import Link from "next/link";

export interface OpcionEmpresa {
  id: string;
  nombre: string;
}

/**
 * Filtro por razón social para los reportes: "Todas" + una pastilla por empresa.
 * Solo tiene sentido para quien ve todos los locales y cuando hay más de una empresa;
 * si no, no se dibuja. Es un enlace (no estado en el cliente) para que la URL se pueda
 * compartir y el reporte siga siendo una página de servidor.
 */
export function FiltroEmpresa({
  empresas,
  seleccionada,
  hrefBase,
  params = {},
}: {
  empresas: OpcionEmpresa[];
  seleccionada: string | null;
  hrefBase: string;
  /** Otros parámetros de la URL que hay que conservar (ej. el día del reporte de caja). */
  params?: Record<string, string | undefined>;
}) {
  if (empresas.length < 2) return null;

  const href = (empresa: string | null) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    if (empresa) q.set("empresa", empresa);
    const s = q.toString();
    return s ? `${hrefBase}?${s}` : hrefBase;
  };
  const pastilla = (activa: boolean) =>
    `flex h-9 items-center rounded-full px-4 text-sm font-bold transition ${
      activa
        ? "bg-electric-600 text-white"
        : "border border-slate-300 bg-white text-slate-600 hover:border-electric-500 hover:text-electric-600"
    }`;

  return (
    <nav aria-label="Filtrar por razón social" className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-semibold text-slate-500">Razón social:</span>
      <Link href={href(null)} className={pastilla(!seleccionada)} aria-current={!seleccionada ? "page" : undefined}>
        Todas
      </Link>
      {empresas.map((e) => (
        <Link
          key={e.id}
          href={href(e.id)}
          className={pastilla(seleccionada === e.id)}
          aria-current={seleccionada === e.id ? "page" : undefined}
        >
          {e.nombre}
        </Link>
      ))}
    </nav>
  );
}
