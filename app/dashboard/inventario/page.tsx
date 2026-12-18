import Link from "next/link";
import { esRolGlobal, puedeEscribir } from "@/lib/auth/permissions";
import { requireSeccionConNivel } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { driveConfigurado } from "@/lib/drive";
import { getCategorias, getLocalesActivos } from "@/lib/cache";
import {
  StockTable,
  type EstadoStock,
  type ProductoStock,
} from "@/features/inventory/components/StockTable";
import { ProductForm } from "@/features/inventory/components/ProductForm";
import { ImportProductos } from "@/features/inventory/components/ImportProductos";

const ESTADOS: EstadoStock[] = ["TODOS", "SIN", "BAJO", "OK"];

export default async function InventarioPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; local?: string }>;
}) {
  // En solo lectura consulta el stock, pero no define mínimos ni ubicaciones
  const { session, escribe: ajusta } = await requireSeccionConNivel("inventario.productos");
  const { estado, local } = await searchParams;
  const mueve = await puedeEscribir(session.rol, "inventario.registrar");
  // El botón "Subir foto" solo tiene sentido si el servidor tiene credenciales de Drive
  const subidaDrive = driveConfigurado();
  const estadoInicial = ESTADOS.includes(estado as EstadoStock)
    ? (estado as EstadoStock)
    : "TODOS";

  const [locales, productos, categorias] = await Promise.all([
    getLocalesActivos(),
    prisma.producto.findMany({
      where: { activo: true },
      include: { stocks: true },
      orderBy: { nombre: "asc" },
    }),
    getCategorias(),
  ]);

  const items: ProductoStock[] = productos.map((p) => ({
    productoId: p.id,
    sku: p.sku,
    nombre: p.nombre,
    marca: p.marca,
    categoriaId: p.categoriaId,
    tipo: p.tipo,
    linea: p.linea,
    unidad: p.unidad,
    codigoBarra: p.codigoBarra,
    precioCosto: p.precioCosto,
    precioVenta: p.precioVenta,
    imagen: p.imagen,
    activo: p.activo,
    porLocal: Object.fromEntries(
      p.stocks.map((s) => [
        s.localId,
        {
          cantidad: s.cantidad,
          stockMin: s.stockMin,
          stockMax: s.stockMax,
          ubicacion: s.ubicacion,
        },
      ]),
    ),
  }));

  const distintos = (valores: (string | null)[]) =>
    [...new Set(valores.filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "es"));
  const tipos = distintos(productos.map((p) => p.tipo));
  const unidades = distintos(productos.map((p) => p.unidad));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-navy-950">Inventario</h1>
          <p className="mt-1 text-slate-500">
            {ajusta
              ? "Stock por local, parámetros de reposición y catálogo"
              : "Consulta del stock de tu local"}{" "}
            · {items.length} productos activos
          </p>
          {!ajusta && (
            <p className="mt-1 text-sm text-slate-400">
              Para mover stock usa{" "}
              <Link
                href="/dashboard/inventario/registrar"
                className="font-bold text-electric-600 hover:underline"
              >
                Registrar documento
              </Link>
              . Los mínimos y ubicaciones los define bodega o administración.
            </p>
          )}
        </div>
        {ajusta && (
          <div className="flex flex-wrap gap-2">
            <ImportProductos
              locales={locales.map((l) => ({ id: l.id, nombre: l.nombre }))}
              localFijo={esRolGlobal(session.rol) ? null : session.localId}
            />
            <ProductForm
              categorias={categorias.map((c) => ({ id: c.id, nombre: c.nombre }))}
              tipos={tipos}
              unidades={unidades}
              subidaDrive={subidaDrive}
            />
          </div>
        )}
      </div>

      <StockTable
        productos={items}
        locales={locales.map((l) => ({ id: l.id, comuna: l.comuna }))}
        localFijo={esRolGlobal(session.rol) ? null : session.localId}
        categorias={categorias.map((c) => ({ id: c.id, nombre: c.nombre }))}
        esAdmin={ajusta}
        puedeAjustar={ajusta}
        puedeMover={mueve}
        estadoInicial={estadoInicial}
        localInicial={locales.some((l) => l.id === local) ? local : undefined}
        subidaDrive={subidaDrive}
      />
    </div>
  );
}
