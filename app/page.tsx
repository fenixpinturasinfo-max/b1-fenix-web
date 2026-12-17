import { Header } from "@/features/landing/components/Header";
import { Hero } from "@/features/landing/components/Hero";
import { TrustStrip } from "@/features/landing/components/TrustStrip";
import { ComoFunciona } from "@/features/landing/components/ComoFunciona";
import { QuePintar } from "@/features/landing/components/QuePintar";
import { BannerRotator } from "@/features/landing/components/BannerRotator";
import { getBannersPublicos, type BannerPublico } from "@/features/banners/queries";
import { FeaturedProducts } from "@/features/landing/components/FeaturedProducts";
import { Brands } from "@/features/landing/components/Brands";
import { Advisory } from "@/features/landing/components/Advisory";
import { Gallery } from "@/features/landing/components/Gallery";
import { Testimonials } from "@/features/landing/components/Testimonials";
import { Stores } from "@/features/landing/components/Stores";
import { Footer } from "@/features/landing/components/Footer";
import { CartDrawer } from "@/features/cart/components/CartDrawer";
import { FloatingWhatsApp } from "@/features/landing/components/FloatingWhatsApp";
import { SectionDivider } from "@/components/ui/SectionDivider";
import { prisma } from "@/lib/prisma";
import { toLocalPublico, type LocalPublico } from "@/features/stores/lib";
import { locations } from "@/features/stores/data/locations";
import { getProductosPublicos } from "@/features/catalog/data/getProductosPublicos";
import { CatalogoEnPausa } from "@/features/landing/components/CatalogoEnPausa";
import { catalogoWebPublicado, ofertasHabilitadas } from "@/lib/configuracion";
import { SiteRoot } from "@/components/ui/SiteRoot";
import { INSTAGRAM_URL } from "@/lib/redes";

// Refresca los datos de locales cada 5 minutos
export const revalidate = 300;

async function getLocales(): Promise<LocalPublico[]> {
  try {
    const locales = await prisma.local.findMany({
      where: { activo: true },
      orderBy: { creadoEn: "asc" },
    });
    if (locales.length > 0) return locales.map(toLocalPublico);
  } catch {
    // BD no disponible: usar datos estáticos de respaldo
  }
  return locations.map((l) => ({
    id: l.id,
    nombre: l.nombre,
    direccion: l.direccion,
    comuna: l.comuna,
    horario: l.horario,
    telefono: null,
    mapsUrl: l.mapsUrl,
    mapsEmbed: l.mapsEmbed,
  }));
}

/** Banners en vivo (Configuración › Banners). Si la BD falla, la portada vuelve al Hero fijo. */
async function getBanners(catalogoVisible: boolean): Promise<BannerPublico[]> {
  try {
    return await getBannersPublicos({ catalogoVisible, ofertas: await ofertasHabilitadas() });
  } catch {
    return [];
  }
}

export default async function Home() {
  // Catálogo oculto (Configuración › General): no se consultan ni se envían productos al
  // navegador, así los precios en revisión tampoco viajan en el código de la página.
  const catalogoVisible = await catalogoWebPublicado();
  const [locales, productos, banners] = await Promise.all([
    getLocales(),
    catalogoVisible ? getProductosPublicos() : Promise.resolve([]),
    getBanners(catalogoVisible),
  ]);
  const comunasDot = locales.map((l) => l.comuna).join(" · ");
  const comunasY =
    locales.length > 1
      ? `${locales
          .slice(0, -1)
          .map((l) => l.comuna)
          .join(", ")} y ${locales[locales.length - 1].comuna}`
      : (locales[0]?.comuna ?? "");

  // Datos estructurados (schema.org) para que Google muestre cada tienda con su dirección.
  // Se escapa "<" para que ningún texto de la BD pueda cerrar el <script>.
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": locales.map((l) => ({
      "@type": "Store",
      name: l.nombre,
      description: "Pintura automotriz y decorativa, insumos y accesorios.",
      address: {
        "@type": "PostalAddress",
        streetAddress: l.direccion,
        addressLocality: l.comuna,
        addressCountry: "CL",
      },
      ...(l.telefono ? { telephone: l.telefono } : {}),
      sameAs: [INSTAGRAM_URL],
    })),
  };

  return (
    <SiteRoot>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <Header
        comunas={comunasY}
        products={productos}
        catalogoVisible={catalogoVisible}
        locales={locales.map((l) => ({
          id: l.id,
          nombre: l.nombre,
          direccion: l.direccion,
          comuna: l.comuna,
          horario: l.horario,
          mapsUrl: l.mapsUrl,
        }))}
      />
      <main className="flex-1">
        {/* Sin banners en vivo, la portada de siempre: nunca queda vacía */}
        {banners.length > 0 ? (
          <>
            {/* Los banners usan h2 (rotan); el título de la página para Google y lectores de pantalla va aquí */}
            <h1 className="sr-only">
              Pinturas Fenix: pintura automotriz y decorativa en {comunasY || "Chile"}
            </h1>
            <BannerRotator banners={banners} />
          </>
        ) : (
          <Hero comunas={comunasDot} catalogoVisible={catalogoVisible} />
        )}
        <TrustStrip nLocales={locales.length} comunas={comunasY} />
        <ComoFunciona comunas={comunasY} />
        {catalogoVisible && <QuePintar products={productos} />}
        {catalogoVisible ? <FeaturedProducts products={productos} /> : <CatalogoEnPausa />}
        {catalogoVisible && <Advisory products={productos} />}
        <Gallery />
        <Testimonials />
        <Brands />
        <Stores locales={locales} />
        <SectionDivider from="var(--color-cloud)" to="#093a66" />
      </main>
      <Footer catalogoVisible={catalogoVisible} comunas={comunasDot} />
      {catalogoVisible && (
        <CartDrawer
          locales={locales.map((l) => ({ id: l.id, nombre: l.nombre, comuna: l.comuna }))}
        />
      )}
      <FloatingWhatsApp />
    </SiteRoot>
  );
}
