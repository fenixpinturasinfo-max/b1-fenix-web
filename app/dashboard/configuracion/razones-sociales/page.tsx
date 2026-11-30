import Link from "next/link";
import { requireSeccionConNivel } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { NuevaRazonSocial, RazonSocialCard } from "@/features/empresas/components/RazonSocialCard";

export default async function RazonesSocialesPage() {
  const { escribe } = await requireSeccionConNivel("config.empresas");

  const [empresas, sinAsignar] = await Promise.all([
    prisma.razonSocial.findMany({
      include: { locales: { select: { nombre: true }, orderBy: { nombre: "asc" } } },
      orderBy: { creadoEn: "asc" },
    }),
    prisma.local.findMany({
      where: { razonSocialId: null, activo: true },
      select: { nombre: true },
      orderBy: { nombre: "asc" },
    }),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-navy-950">Razones sociales</h1>
          <p className="mt-1 max-w-2xl text-slate-500">
            Las empresas (RUT) dueñas de las tiendas. Sus datos encabezan las boletas, facturas y
            órdenes de compra de cada tienda.
          </p>
        </div>
        {escribe && <NuevaRazonSocial />}
      </div>

      {sinAsignar.length > 0 && (
        <p className="rounded-2xl border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-5 py-4 text-sm text-[#b45309]">
          <b>
            {sinAsignar.length === 1 ? "1 tienda no tiene" : `${sinAsignar.length} tiendas no tienen`} razón social:
          </b>{" "}
          {sinAsignar.map((l) => l.nombre).join(", ")}. Sus documentos salen sin RUT ni razón social.{" "}
          <Link href="/dashboard/configuracion/locales" className="font-bold underline">
            Asignarla en Locales
          </Link>
        </p>
      )}

      {empresas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="font-semibold text-navy-950">Aún no hay razones sociales</p>
          <p className="mt-1 text-sm text-slate-500">
            Crea la primera con su RUT y representante legal, y después asígnala a sus tiendas.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {empresas.map((e) => (
            <RazonSocialCard
              key={e.id}
              empresa={{
                id: e.id,
                razonSocial: e.razonSocial,
                rut: e.rut,
                giro: e.giro,
                direccion: e.direccion,
                comuna: e.comuna,
                representanteNombre: e.representanteNombre,
                representanteRut: e.representanteRut,
              }}
              tiendas={e.locales.map((l) => l.nombre)}
              puedeEditar={escribe}
            />
          ))}
        </div>
      )}
    </div>
  );
}
