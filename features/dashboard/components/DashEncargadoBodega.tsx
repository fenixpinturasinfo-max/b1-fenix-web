import Link from "next/link";
import { formatCLP } from "@/lib/format";
import { KpiCard } from "@/components/ui/KpiCard";
import { PanelDash } from "@/components/ui/PanelDash";
import { BandejaPendientes, type Pendiente } from "@/components/ui/TarjetaPendiente";
import {
  IconAlert,
  IconBox,
  IconFile,
  IconPackageX,
  IconStore,
  IconTruck,
} from "@/components/ui/icons";
import type { DatosEncargadoBodega } from "../queries";

/**
 * Dashboard del encargado de bodega.
 *
 * Su pregunta al abrir el sistema es "¿dónde falta mercadería y qué pido?". Por eso el
 * orden es: pendientes de todas las tiendas, luego dónde está el problema (por tienda) y
 * al final qué productos son. Cada bloque termina en la acción: ver el quiebre o pedir.
 */
export function DashEncargadoBodega({
  datos,
  puedeSolicitar,
  puedeContar,
}: {
  datos: DatosEncargadoBodega;
  /** Con Toma de inventario en Total puede abrir conteos en cualquier tienda */
  puedeContar: boolean;
  /** Con Solicitudes en solo lectura ve el estado, pero no se le ofrece crear */
  puedeSolicitar: boolean;
}) {
  const {
    productos,
    conStock,
    agotados,
    bajos,
    valor,
    compras,
    solicitudesAbiertas,
    tomasPorContar,
    tomasPorAjustar,
    tiendas,
    trasladables,
    totalTrasladables,
  } = datos;

  const pendientes: Pendiente[] = [
    {
      n: agotados,
      titulo: "Agotados en todas las tiendas",
      descripcion: "No quedan en ninguna bodega · hay que comprar",
      href: "/dashboard/inventario?estado=SIN",
      cta: "Ver productos",
      tono: "critico",
      icon: <IconPackageX size={18} />,
    },
    {
      n: bajos,
      titulo: "Bajo el mínimo",
      descripcion: "Conviene reponer antes de que se agoten",
      href: "/dashboard/inventario?estado=BAJO",
      cta: "Revisar",
      tono: "atencion",
      icon: <IconAlert size={18} />,
    },
    {
      n: solicitudesAbiertas,
      titulo: "Solicitudes pendientes",
      descripcion: "Reposiciones pedidas y aún sin resolver",
      href: "/dashboard/solicitudes?estado=PENDIENTE",
      cta: "Ver solicitudes",
      tono: "info",
      icon: <IconFile size={18} />,
    },
    {
      n: compras.porRecibir,
      titulo: "OC por recibir",
      descripcion:
        compras.atrasadas > 0
          ? `${compras.atrasadas} ya pasó la fecha comprometida`
          : "Mercadería en camino desde el proveedor",
      href: "/dashboard/compras?estado=ABIERTAS",
      cta: "Ver órdenes",
      tono: compras.atrasadas > 0 ? "atencion" : "info",
      icon: <IconTruck size={18} />,
    },
    {
      n: tomasPorContar,
      titulo: "Tomas en conteo",
      descripcion: "Abiertas · las cuenta la bodega de la tienda o tú",
      href: "/dashboard/inventario/tomas",
      cta: "Ver tomas",
      tono: "info",
      icon: <IconBox size={18} />,
    },
    {
      n: tomasPorAjustar,
      titulo: "Tomas esperando ajuste",
      descripcion: "Ya contadas · gerencia debe revisar y aplicar",
      href: "/dashboard/inventario/tomas",
      cta: "Ver diferencias",
      tono: "atencion",
      icon: <IconFile size={18} />,
    },
  ];

  return (
    <div className="space-y-5">
      {(puedeSolicitar || puedeContar) && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-bold text-navy-950">¿Qué necesitas hacer?</p>
            <p className="text-sm text-slate-500">
              Pide reposición para una tienda o abre un conteo de su bodega.
            </p>
          </div>
          {puedeContar && (
            <Link
              href="/dashboard/inventario/tomas"
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-navy-950 transition hover:border-electric-500"
            >
              Toma de inventario
            </Link>
          )}
          {puedeSolicitar && (
            <Link
              href="/dashboard/solicitudes/nueva"
              className="inline-flex min-h-11 items-center rounded-xl bg-fenix-600 px-5 text-sm font-bold text-white transition hover:bg-fenix-700"
            >
              + Nueva solicitud
            </Link>
          )}
        </div>
      )}

      <BandejaPendientes
        items={pendientes}
        vacio="Todo al día · ninguna tienda tiene quiebres ni reposiciones pendientes"
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard
          label="Productos con stock"
          valor={String(conStock)}
          sub={`de ${productos} productos activos`}
          tono={agotados > 0 ? "atencion" : "ok"}
          icon={<IconStore size={20} />}
          href="/dashboard/inventario"
        />
        <KpiCard
          label="Se resuelven con traslado"
          valor={String(totalTrasladables)}
          sub="faltan en una tienda y hay en otra"
          icon={<IconTruck size={20} />}
        />
        <KpiCard
          label="Valor del inventario"
          valor={formatCLP(valor)}
          sub="a precio de costo · todas las tiendas"
          icon={<IconBox size={20} />}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <PanelDash titulo="Quiebres por tienda" icon={<IconStore size={18} />}>
          {tiendas.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">No hay tiendas activas.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {tiendas.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-navy-950">{t.nombre}</p>
                    <p className="text-xs text-slate-400">
                      {t.conStock} de {productos} productos con stock
                    </p>
                  </div>
                  <Chip n={t.quiebres} texto="sin stock" clase="bg-fenix-600/10 text-fenix-600" />
                  <Chip n={t.bajos} texto="bajo mínimo" clase="bg-[#f59e0b]/15 text-[#b45309]" />
                  {t.quiebres + t.bajos === 0 ? (
                    <span className="rounded-full bg-lime-400/15 px-2.5 py-1 text-xs font-bold text-[#4d7c0f]">
                      ✓ Al día
                    </span>
                  ) : (
                    <Link
                      href={`/dashboard/inventario?estado=${t.quiebres > 0 ? "SIN" : "BAJO"}&local=${t.id}`}
                      className="inline-flex min-h-9 items-center text-xs font-bold text-electric-600 hover:underline"
                    >
                      Ver detalle →
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </PanelDash>

        <PanelDash titulo="Se resuelven con un traslado" icon={<IconTruck size={18} />}>
          {trasladables.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              Ningún producto falta en una tienda teniendo stock en otra.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {trasladables.map((p) => (
                  <li key={p.productoId} className="py-2.5 text-sm">
                    <p className="truncate font-semibold text-navy-950">{p.nombre}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Falta en <b className="text-fenix-600">{p.faltaEn.join(", ")}</b>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Hay en{" "}
                      <b className="text-[#4d7c0f]">
                        {p.hayEn.map((h) => `${h.tienda} (${h.cantidad})`).join(", ")}
                      </b>
                    </p>
                  </li>
                ))}
              </ul>
              {totalTrasladables > trasladables.length && (
                <p className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-400">
                  Se muestran {trasladables.length} de {totalTrasladables}, primero los que tienen
                  más unidades para repartir.
                </p>
              )}
            </>
          )}
        </PanelDash>
      </div>
    </div>
  );
}

function Chip({ n, texto, clase }: { n: number; texto: string; clase: string }) {
  if (n === 0) return null;
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${clase}`}>
      {n} {texto}
    </span>
  );
}
