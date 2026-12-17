import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { INSTAGRAM_URL } from "@/lib/redes";


/**
 * Galería de trabajos y tiendas. Se oculta sola mientras la lista esté vacía: mejor no
 * mostrar la sección que mostrar cuadros de relleno a los clientes.
 *
 * Para publicarla: guarda fotos reales (cuadradas, ~1200 px) en public/gallery/ y agrégalas
 * aquí, por ejemplo:
 *   { src: "/gallery/pintura-completa.jpg", alt: "Auto rojo recién pintado", label: "Pintura completa" },
 */
const items: { src: string; alt: string; label: string }[] = [];

export function Gallery() {
  if (items.length === 0) return null;
  return (
    <section className="bg-cloud py-14 sm:py-20">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionTitle kicker="Galería" title="Nuestro trabajo habla" />
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-10 inline-flex h-11 items-center rounded-xl border border-slate-300 bg-white px-5 font-semibold text-navy-950 transition hover:border-electric-500 hover:text-electric-600"
          >
            Ver más en Instagram →
          </a>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {items.map((item) => (
            <a
              key={item.src}
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative aspect-square overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <Image
                src={item.src}
                alt={item.alt}
                fill
                sizes="(max-width: 1024px) 50vw, 25vw"
                className="object-cover transition group-hover:scale-105"
              />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy-950/80 to-transparent px-4 pb-3 pt-8 text-sm font-bold text-white">
                {item.label}
              </span>
            </a>
          ))}
        </div>
      </Container>
    </section>
  );
}
