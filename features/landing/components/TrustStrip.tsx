import { Container } from "@/components/ui/Container";

const iconos = {
  // Insignia: marcas reconocidas
  marcas: (
    <>
      <circle cx="12" cy="9" r="6" />
      <path d="m8.5 14.2-1.5 7 5-2.7 5 2.7-1.5-7" />
    </>
  ),
  // Pin: locales
  locales: (
    <>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  // Globo de conversación: asesoría
  asesoria: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12ZM9 10.5h.01M12 10.5h.01M15 10.5h.01" />,
};

export function TrustStrip({
  nLocales = 2,
  comunas = "San Bernardo y Buin",
}: {
  nLocales?: number;
  comunas?: string;
}) {
  const items = [
    { icono: iconos.marcas, title: "+9 marcas líderes", sub: "Sikkens, 3M, Sherwin-Williams y más" },
    {
      icono: iconos.locales,
      title: `${nLocales} ${nLocales === 1 ? "local" : "locales"} para retirar`,
      // Mismo compromiso que el checkout ("listo el mismo día hábil")
      sub: `${comunas} · listo el mismo día hábil`,
    },
    { icono: iconos.asesoria, title: "Asesoría experta", sub: "Te ayudamos a elegir el producto correcto" },
  ];

  return (
    <section className="border-b border-slate-200 bg-cloud">
      <Container className="grid gap-5 py-7 sm:grid-cols-3 sm:gap-6">
        {items.map((i) => (
          <div key={i.title} className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-electric-600 shadow-sm ring-1 ring-slate-200"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                {i.icono}
              </svg>
            </span>
            <div>
              <p className="font-bold text-navy-950">{i.title}</p>
              <p className="text-sm text-slate-600">{i.sub}</p>
            </div>
          </div>
        ))}
      </Container>
    </section>
  );
}
