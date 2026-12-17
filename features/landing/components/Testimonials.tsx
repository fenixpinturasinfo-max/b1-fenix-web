import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";

/**
 * Testimonios de clientes. Solo reseñas REALES (idealmente copiadas de Google Maps, con
 * permiso o firmadas como allí aparecen). Mientras la lista esté vacía, la sección no se
 * muestra. Ejemplo:
 *   { quote: "Texto de la reseña…", name: "Nombre A.", role: "Taller de pintura, Buin" },
 */
const testimonials: { quote: string; name: string; role: string }[] = [];

export function Testimonials() {
  if (testimonials.length === 0) return null;
  return (
    <section className="py-14 sm:py-20">
      <Container>
        <SectionTitle kicker="Clientes" title="Lo que dicen los talleres" />
        <div className="grid gap-6 md:grid-cols-3">
          {testimonials.map((t) => (
            <figure
              key={t.name}
              className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-7"
            >
              <div aria-hidden="true" className="text-4xl font-black leading-none text-electric-600">
                &ldquo;
              </div>
              <blockquote className="flex-1 text-slate-700">{t.quote}</blockquote>
              <figcaption>
                <p className="font-bold text-navy-950">{t.name}</p>
                <p className="text-sm text-slate-500">{t.role}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      </Container>
    </section>
  );
}
