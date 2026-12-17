import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { IconoWhatsApp } from "@/components/ui/IconoWhatsApp";
import { buildColorUrl } from "@/lib/whatsapp";

/** Íconos de trazo (heredan el color del texto). */
const iconos = {
  mensaje: (
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12ZM8.5 10.5h7M8.5 13.5h4.5" />
  ),
  mezcla: (
    <>
      <path d="M12 3s-5.5 6.2-5.5 10a5.5 5.5 0 0 0 11 0C17.5 9.2 12 3 12 3Z" />
      <path d="M9.5 14a2.5 2.5 0 0 0 2.5 2.5" />
    </>
  ),
  tienda: (
    <>
      <path d="M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5V20h16V9.5" />
      <path d="M9.5 20v-5h5v5" />
    </>
  ),
};

const pasos = [
  {
    icono: iconos.mensaje,
    titulo: "Cuéntanos qué necesitas",
    texto: "Envíanos el código de color de tu auto, una foto o una muestra, por WhatsApp o en el local.",
  },
  {
    icono: iconos.mezcla,
    titulo: "Preparamos tu pintura",
    texto: "Igualamos el color con equipos profesionales y te armamos el resto: barniz, masillas y lijas.",
  },
  {
    icono: iconos.tienda,
    titulo: "Retira en tu local",
    texto: "Te avisamos cuando esté listo para que lo retires sin esperas.",
  },
];

/** "Cómo funciona": explica en 3 pasos el servicio de igualación de color. */
export function ComoFunciona({ comunas }: { comunas: string }) {
  return (
    <section className="py-14 sm:py-20">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionTitle id="como-funciona" kicker="Cómo funciona" title="Tu color exacto en 3 pasos" />
          <a
            href={buildColorUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="mb-10 inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 font-semibold text-navy-950 transition hover:border-electric-500 hover:text-electric-600"
          >
            <IconoWhatsApp size={18} />
            Enviar mi código de color
          </a>
        </div>
        <ol className="grid gap-6 md:grid-cols-3">
          {pasos.map((p, i) => (
            <li key={p.titulo} className="relative flex gap-4 rounded-2xl border border-slate-200 bg-white p-6">
              <span
                aria-hidden="true"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-electric-50 text-electric-600"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {p.icono}
                </svg>
              </span>
              <div>
                <p className="text-xs font-black uppercase tracking-widest text-fenix-600">Paso {i + 1}</p>
                <h3 className="mt-1 text-lg font-bold text-navy-950">{p.titulo}</h3>
                <p className="mt-1 text-slate-600">
                  {p.texto}
                  {i === 2 && comunas && <> Estamos en {comunas}.</>}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
