import { Container } from "@/components/ui/Container";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { telefonoLegible, type LocalPublico } from "@/features/stores/lib";
import { buildLocalUrl } from "@/lib/whatsapp";
import { EstadoLocal } from "./EstadoLocal";
import { MapaLocal } from "./MapaLocal";

const boton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition";

export function Stores({ locales }: { locales: LocalPublico[] }) {
  return (
    <section className="bg-cloud py-14 sm:py-20">
      <Container>
        <SectionTitle id="locales" kicker="Locales" title="Visítanos" />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {locales.map((l) => (
            <article
              key={l.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <MapaLocal nombre={l.nombre} embed={l.mapsEmbed} />
              <div className="flex flex-1 flex-col gap-2 p-6">
                <h3 className="text-xl font-bold text-navy-950">{l.nombre}</h3>
                <EstadoLocal horario={l.horario} />
                <p className="text-slate-600">
                  <span aria-hidden="true">📍 </span>
                  {l.direccion}, {l.comuna}
                </p>
                {l.horario && (
                  <p className="text-sm text-slate-500">
                    <span aria-hidden="true">🕒 </span>
                    {l.horario}
                  </p>
                )}
                {l.telefono && (
                  <p className="text-sm text-slate-500">
                    <span aria-hidden="true">☎ </span>
                    {telefonoLegible(l.telefono)}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-3">
                  <a
                    href={l.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${boton} border border-slate-300 text-navy-950 hover:border-electric-500 hover:text-electric-600`}
                  >
                    Cómo llegar →
                  </a>
                  <a
                    href={buildLocalUrl(l.nombre)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Escribir por WhatsApp a ${l.nombre}`}
                    className={`${boton} bg-[#15803d] text-white hover:opacity-90`}
                  >
                    WhatsApp
                  </a>
                  {l.telefono && (
                    <a
                      href={`tel:${l.telefono}`}
                      aria-label={`Llamar a ${l.nombre}`}
                      className={`${boton} border border-slate-300 text-navy-950 hover:border-electric-500 hover:text-electric-600`}
                    >
                      Llamar
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </Container>
    </section>
  );
}
