import { buildAdvisoryUrl } from "@/lib/whatsapp";
import { IconoWhatsApp } from "@/components/ui/IconoWhatsApp";

/** Botón flotante de WhatsApp, clave para conversión en móvil. */
export function FloatingWhatsApp() {
  return (
    <a
      href={buildAdvisoryUrl()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Escríbenos por WhatsApp"
      className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] shadow-card transition hover:scale-105"
    >
      <IconoWhatsApp size={28} className="text-white" />
    </a>
  );
}
