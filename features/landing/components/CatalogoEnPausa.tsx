import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { buildQuoteUrl } from "@/lib/whatsapp";

/**
 * Ocupa el lugar del catálogo cuando está oculto desde Configuración › General.
 * Conserva el ancla #ofertas para que "Ver catálogo" y el menú no queden apuntando a la nada,
 * y le da al visitante un camino para seguir: cotizar por WhatsApp o ir a un local.
 */
export function CatalogoEnPausa() {
  return (
    <section className="bg-cloud py-14 sm:py-20">
      <Container>
        <SectionTitle id="ofertas" kicker="Catálogo" title="Estamos actualizando nuestro catálogo" />
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
          <p className="max-w-2xl text-base text-slate-600 sm:text-lg">
            Estamos poniendo al día productos y precios, así que por ahora no los mostramos en línea.
            Mientras tanto te cotizamos al momento: cuéntanos qué necesitas y te respondemos con precio
            y disponibilidad en tu local más cercano.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <a
              href={buildQuoteUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-flame flex h-13 items-center justify-center rounded-xl px-7 text-base font-bold text-white shadow-glow transition hover:opacity-90"
            >
              Cotizar por WhatsApp
            </a>
            <a
              href="#locales"
              className="flex h-13 items-center justify-center rounded-xl border-2 border-navy-950 px-7 text-base font-bold text-navy-950 transition hover:bg-navy-950 hover:text-white"
            >
              Ver locales y horarios
            </a>
          </div>
        </div>
      </Container>
    </section>
  );
}
