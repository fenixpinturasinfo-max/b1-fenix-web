import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { brands } from "@/features/catalog/data/products";

/**
 * Logos disponibles en public/marcas/. Para sumar uno: guarda el archivo oficial (SVG o PNG
 * con fondo transparente, idealmente de la página de prensa de la marca o del proveedor) y
 * agrégalo aquí. La marca sin logo se muestra con su nombre en la misma tarjeta.
 */
const LOGOS: Record<string, string> = {
  "3M": "/marcas/3m.svg",
  Würth: "/marcas/wurth.svg",
};

export function Brands() {
  return (
    <section className="py-14 sm:py-20">
      <Container>
        <SectionTitle id="marcas" kicker="Marcas" title="Trabajamos con los líderes" />
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {brands.map((b) => {
            const logo = LOGOS[b];
            return (
              <li
                key={b}
                // Fondo blanco real también en modo oscuro: los logos están pensados para fondo claro
                className="group flex h-20 items-center justify-center rounded-2xl border border-slate-200 bg-[#ffffff] px-5 transition hover:border-electric-500 hover:shadow-sm"
              >
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- SVG estático: next/image no aporta nada
                  <img
                    src={logo}
                    alt={b}
                    loading="lazy"
                    className="max-h-9 w-auto max-w-[70%] object-contain opacity-80 grayscale transition group-hover:opacity-100 group-hover:grayscale-0"
                  />
                ) : (
                  <span className="text-center text-sm font-black uppercase tracking-wider text-[#475569] transition group-hover:text-[#0b0f17]">
                    {b}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}
