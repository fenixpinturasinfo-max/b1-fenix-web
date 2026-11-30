import Link from "next/link";
import { requireSeccion } from "@/lib/auth/guards";
import { esRolGlobal } from "@/lib/auth/permissions";
import { fmtFecha, inicioDia, partesSantiago, sumarDias } from "@/lib/fechas";
import { diasDeCaja } from "@/features/pos/queries";
import { LineaTiempoCaja } from "@/features/pos/components/LineaTiempoCaja";
import { TOLERANCIA_DESCUADRE } from "@/features/pos/caja";
import { formatCLP } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { FiltroEmpresa } from "@/features/empresas/components/FiltroEmpresa";

/** `?dia=YYYY-MM-DD`; sin parámetro, hoy. */
function fechaDe(param: string | undefined): Date {
  if (!param || !/^\d{4}-\d{2}-\d{2}$/.test(param)) return inicioDia();
  const [a, m, d] = param.split("-").map(Number);
  return inicioDia(new Date(Date.UTC(a, m - 1, d, 12)));
}

function claveDia(f: Date): string {
  const p = partesSantiago(f);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export default async function ReporteCajaPage({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; empresa?: string }>;
}) {
  const session = await requireSeccion("reportes.caja");
  const { dia, empresa: empresaParam } = await searchParams;
  const fecha = fechaDe(dia);
  const esGlobal = esRolGlobal(session.rol);

  const empresas = esGlobal
    ? await prisma.razonSocial.findMany({
        where: { locales: { some: {} } },
        select: { id: true, razonSocial: true },
        orderBy: { razonSocial: "asc" },
      })
    : [];
  const empresa = empresas.find((e) => e.id === empresaParam) ?? null;
  // Los enlaces de día conservan la razón social elegida
  const conEmpresa = (href: string) =>
    empresa ? `${href}${href.includes("?") ? "&" : "?"}empresa=${empresa.id}` : href;

  const dias = await diasDeCaja(fecha, {
    esGlobal,
    localId: esGlobal ? null : session.localId,
    razonSocialId: empresa?.id ?? null,
  });

  const anterior = claveDia(sumarDias(fecha, -1));
  const siguiente = claveDia(sumarDias(fecha, 1));
  const esHoy = claveDia(fecha) === claveDia(inicioDia());

  const nav =
    "flex h-10 items-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-600 transition hover:border-electric-500 hover:text-electric-600";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-navy-950">Caja y turnos</h1>
          <p className="mt-1 text-slate-500">
            {!esGlobal
              ? session.localNombre
              : empresa
                ? `Locales de ${empresa.razonSocial}`
                : "Todos los locales"}{" "}
            ·{" "}
            {fmtFecha(fecha)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={conEmpresa(`/dashboard/reportes/caja?dia=${anterior}`)} className={nav}>
            ‹ Día anterior
          </Link>
          {!esHoy && (
            <Link href={conEmpresa("/dashboard/reportes/caja")} className={nav}>
              Hoy
            </Link>
          )}
          <Link
            href={conEmpresa(`/dashboard/reportes/caja?dia=${siguiente}`)}
            aria-disabled={esHoy}
            className={`${nav} ${esHoy ? "pointer-events-none opacity-40" : ""}`}
          >
            Día siguiente ›
          </Link>
        </div>
      </div>

      <FiltroEmpresa
        empresas={empresas.map((e) => ({ id: e.id, nombre: e.razonSocial }))}
        seleccionada={empresa?.id ?? null}
        hrefBase="/dashboard/reportes/caja"
        params={{ dia }}
      />

      {dias.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-400">
          Nadie abrió caja este día.
        </p>
      ) : (
        dias.map((d) => <LineaTiempoCaja key={d.localId} dia={d} />)
      )}

      <p className="text-sm text-slate-400">
        Una diferencia bajo {formatCLP(TOLERANCIA_DESCUADRE)} no se marca: perseguir el vuelto
        de $200 desgasta al equipo y convierte el rojo en ruido. Los movimientos de caja
        —sangrías, gastos e ingresos— ya están descontados del efectivo esperado.
      </p>
    </div>
  );
}
