import { requireSeccionConNivel } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { driveConfigurado } from "@/lib/drive";
import { ofertasHabilitadas } from "@/lib/configuracion";
import { getBannersAdmin } from "@/features/banners/queries";
import { BannersAdmin } from "@/features/banners/components/BannersAdmin";
import type { ProductoElegible } from "@/features/banners/components/BannerForm";

export const metadata = { title: "Banners de la tienda" };

export default async function BannersPage() {
  const { escribe } = await requireSeccionConNivel("config.banners");

  const [banners, productos, ofertas] = await Promise.all([
    getBannersAdmin(),
    // Para el buscador del banner de artículo: solo lo que el formulario muestra.
    escribe
      ? prisma.producto.findMany({
          where: { activo: true },
          select: {
            id: true,
            sku: true,
            nombre: true,
            marca: true,
            precioVenta: true,
            precioAnterior: true,
            imagen: true,
            stocks: { select: { cantidad: true } },
          },
          orderBy: { nombre: "asc" },
        })
      : Promise.resolve([]),
    ofertasHabilitadas(),
  ]);

  const elegibles: ProductoElegible[] = productos.map((p) => ({
    id: p.id,
    sku: p.sku,
    nombre: p.nombre,
    marca: p.marca,
    precioVenta: p.precioVenta,
    precioAnterior: p.precioAnterior,
    imagen: p.imagen,
    stock: p.stocks.reduce((n, s) => n + Math.max(0, s.cantidad), 0),
  }));

  return (
    <BannersAdmin
      banners={banners}
      productos={elegibles}
      escribe={escribe}
      subidaDisponible={driveConfigurado("banners")}
      subidaVideoDisponible={driveConfigurado("videos")}
      ofertas={ofertas}
    />
  );
}
