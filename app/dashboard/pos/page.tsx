import Link from "next/link";
import { esRolGlobal, puedeEscribir } from "@/lib/auth/permissions";
import { requireSeccion } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { AbrirCajaForm, CerrarCajaForm } from "@/features/pos/components/CajaForms";
import { PosVenta, type PosProducto } from "@/features/pos/components/PosVenta";
import { MovimientosCaja } from "@/features/pos/components/MovimientosCaja";
import { esDescuadre, saldoMovimientos } from "@/features/pos/caja";
import { formatCLP } from "@/lib/format";
import { SECCION_DESCUENTO } from "@/lib/descuento";
import { topeDe } from "@/features/descuentos/topes";

export default async function PosPage({
  searchParams,
}: {
  searchParams: Promise<{ cerrada?: string }>;
}) {
  const session = await requireSeccion("ventas.pos");
  const { cerrada } = await searchParams;
  // Si el cajero ya puede descontar, el modal no le pide credenciales de supervisor.
  const puedeDescontar = await puedeEscribir(session.rol, SECCION_DESCUENTO);
  const tope = puedeDescontar ? null : await topeDe(session.rol);

  const locales = await prisma.local.findMany({
    where: { activo: true },
    orderBy: { nombre: "asc" },
  });

  // Caja abierta del usuario
  const caja = await prisma.cajaSesion.findFirst({
    where: { usuarioId: session.sub, estado: "ABIERTA" },
    include: {
      local: true,
      ventas: { where: { estado: "COMPLETADA" }, orderBy: { creadoEn: "desc" } },
      movimientos: { orderBy: { creadoEn: "desc" } },
    },
  });

  if (!caja) {
    // Resultado del arqueo recién cerrado (solo el propio: el id viaja en la URL)
    const recien = cerrada
      ? await prisma.cajaSesion.findFirst({
          where: { id: cerrada, usuarioId: session.sub, estado: "CERRADA" },
          select: { montoCierre: true, montoEsperado: true, diferencia: true, local: { select: { nombre: true } } },
        })
      : null;

    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-black text-navy-950">POS / Ventas</h1>
        {recien && <ResultadoArqueo {...recien} />}
        <AbrirCajaForm
          locales={locales.map((l) => ({ id: l.id, nombre: l.nombre }))}
          localFijo={esRolGlobal(session.rol) ? null : session.localId}
        />
      </div>
    );
  }

  // Productos con stock del local de la caja
  const productos = await prisma.producto.findMany({
    where: { activo: true },
    include: { stocks: { where: { localId: caja.localId } }, categoria: true },
    orderBy: { nombre: "asc" },
  });

  const posProductos: PosProducto[] = productos.map((p) => ({
    id: p.id,
    sku: p.sku,
    codigoBarra: p.codigoBarra,
    nombre: p.nombre,
    marca: p.marca,
    categoria: p.categoria.nombre,
    imagen: p.imagen,
    precioVenta: p.precioVenta,
    stock: p.stocks[0]?.cantidad ?? 0,
  }));

  const totalVentas = caja.ventas.reduce((n, v) => n + v.total, 0);
  const saldoMovs = saldoMovimientos(caja.movimientos);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-navy-950">POS / Ventas</h1>
          <p className="mt-1 text-slate-500">
            {caja.local.nombre} · Caja abierta · {caja.ventas.length} ventas del turno (
            {formatCLP(totalVentas)})
          </p>
        </div>
        <Link
          href="/dashboard/pos/boletas"
          className="h-10 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold leading-10 text-slate-600 transition hover:border-electric-500 hover:text-electric-600"
        >
          Ver boletas →
        </Link>
      </div>

      <PosVenta
        cajaId={caja.id}
        localId={caja.localId}
        productos={posProductos}
        puedeDescontar={puedeDescontar}
        tope={tope}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Últimas ventas del turno */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="mb-3 text-lg font-bold text-navy-950">Ventas del turno</h2>
          {caja.ventas.length === 0 ? (
            <p className="py-4 text-sm text-slate-400">Aún no hay ventas en este turno.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {caja.ventas.slice(0, 10).map((v) => (
                <li key={v.id} className="flex items-center justify-between py-2.5">
                  <span className="font-mono text-xs text-slate-500">
                    {caja.local.codigo}-{String(v.correlativo).padStart(6, "0")}
                  </span>
                  <span className="text-slate-500">{v.medioPago.toLowerCase()}</span>
                  <span className="font-bold text-navy-950">{formatCLP(v.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <CerrarCajaForm cajaId={caja.id} nVentas={caja.ventas.length} />

        <MovimientosCaja
          cajaId={caja.id}
          saldo={saldoMovs}
          movimientos={caja.movimientos.map((m) => ({
            id: m.id,
            tipo: m.tipo,
            monto: m.monto,
            motivo: m.motivo,
            creadoEn: m.creadoEn,
          }))}
        />
      </div>
    </div>
  );
}

function ResultadoArqueo({
  montoCierre,
  montoEsperado,
  diferencia,
  local,
}: {
  montoCierre: number | null;
  montoEsperado: number | null;
  diferencia: number | null;
  local: { nombre: string };
}) {
  const dif = diferencia ?? 0;
  const descuadre = esDescuadre(dif);
  return (
    <div
      role="status"
      className={`mx-auto max-w-md rounded-2xl border p-6 ${descuadre ? "border-fenix-600/40 bg-fenix-600/5" : "border-lime-400/50 bg-lime-400/10"}`}
    >
      <h2 className="text-lg font-bold text-navy-950">Caja cerrada · {local.nombre}</h2>
      <dl className="mt-3 space-y-1.5 text-sm">
        <div className="flex justify-between">
          <dt className="text-slate-600">Efectivo contado</dt>
          <dd className="font-semibold tabular-nums text-navy-950">{formatCLP(montoCierre ?? 0)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-600">Efectivo esperado</dt>
          <dd className="font-semibold tabular-nums text-navy-950">{formatCLP(montoEsperado ?? 0)}</dd>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-1.5">
          <dt className="font-bold text-navy-950">{dif === 0 ? "Cuadrada" : dif > 0 ? "Sobrante" : "Faltante"}</dt>
          <dd className={`font-black tabular-nums ${descuadre ? "text-fenix-600" : "text-[#4d7c0f]"}`}>
            {dif === 0 ? "✓" : formatCLP(Math.abs(dif))}
          </dd>
        </div>
      </dl>
      {descuadre && (
        <p className="mt-3 text-xs text-slate-600">
          La diferencia quedó registrada en el turno y tu encargado la verá en Reportes › Caja y turnos.
        </p>
      )}
    </div>
  );
}
