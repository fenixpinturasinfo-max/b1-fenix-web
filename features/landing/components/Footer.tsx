import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { buildAdvisoryUrl } from "@/lib/whatsapp";
import { INSTAGRAM_URL, INSTAGRAM_USUARIO } from "@/lib/redes";
import { IconoInstagram } from "@/components/ui/IconoInstagram";
import { IconoWhatsApp } from "@/components/ui/IconoWhatsApp";

export function Footer({
  catalogoVisible = true,
  comunas = "",
}: {
  catalogoVisible?: boolean;
  /** "San Bernardo · Buin · Rancagua", sale de los locales activos. */
  comunas?: string;
}) {
  return (
    <footer id="contacto" className="bg-[#093a66] py-14">
      <Container className="grid gap-10 sm:grid-cols-3">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border-2 border-white/30 bg-white">
              <Image
                src="/logo-fenix.png?v=2"
                alt="Logo Pinturas Fenix"
                width={44}
                height={44}
                className="h-full w-full object-cover"
              />
            </span>
            <p className="text-lg font-black text-white">
              PINTURAS <span className="text-flame">FENIX</span>
            </p>
          </div>
          <p className="mt-3 text-sm text-mist/80">
            Pintura automotriz y decorativa, insumos y accesorios.
            {comunas && <> {comunas}, Chile.</>}
          </p>
          <div className="mt-5 flex gap-3">
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Instagram ${INSTAGRAM_USUARIO}`}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 text-white transition hover:border-transparent hover:bg-[linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)]"
            >
              <IconoInstagram size={20} />
            </a>
            <a
              href={buildAdvisoryUrl()}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp Pinturas Fenix"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 text-white transition hover:border-transparent hover:bg-[#25D366]"
            >
              <IconoWhatsApp size={20} />
            </a>
          </div>
        </div>
        <nav aria-label="Enlaces del sitio">
          <p className="mb-3 text-sm font-bold uppercase tracking-wider text-mist/60">Sitio</p>
          <ul className="space-y-2 text-sm">
            {(catalogoVisible
              ? [
                  ["#lineas", "Automotriz y Decorativa"],
                  ["#ofertas", "Ofertas"],
                  ["#marcas", "Marcas"],
                  ["#locales", "Locales"],
                ]
              : [
                  ["#marcas", "Marcas"],
                  ["#locales", "Locales"],
                ]
            ).map(([href, label]) => (
              <li key={href}>
                <a href={href} className="text-mist transition hover:text-white">{label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <p className="mb-3 text-sm font-bold uppercase tracking-wider text-mist/60">Contacto</p>
          <ul className="space-y-2 text-sm">
            <li>
              <a
                href={buildAdvisoryUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-mist transition hover:text-white"
              >
                <IconoWhatsApp size={16} />
                WhatsApp
              </a>
            </li>
            <li>
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-mist transition hover:text-white"
              >
                <IconoInstagram size={16} />
                Instagram {INSTAGRAM_USUARIO}
              </a>
            </li>
            <li>
              <a href="/login" className="text-mist/50 transition hover:text-white">
                Acceso equipo
              </a>
            </li>
          </ul>
        </div>
      </Container>
      <Container className="mt-10 border-t border-white/15 pt-6">
        <p className="text-xs text-mist/50">
          © {new Date().getFullYear()} Pinturas Fenix. Todos los derechos reservados.
        </p>
      </Container>
    </footer>
  );
}
