import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { CheckoutForm, type LocalCheckout } from "@/features/checkout/components/CheckoutForm";
import { catalogoWebPublicado } from "@/lib/configuracion";
import { buildQuoteUrl } from "@/lib/whatsapp";

export const metadata = {
  title: "Finalizar compra · Pinturas Fenix",
  robots: { index: false },
};

/** Mismo puente slug↔código que usa el catálogo público (ver getProductosPublicos). */
const CODIGO_A_SLUG: Record<string, string> = { SB: "san-bernardo", BU: "buin" };

export default async function CheckoutPage() {
  // Catálogo oculto (Configuración › General): tampoco se compra por un enlace guardado.
  if (!(await catalogoWebPublicado())) {
    return (
      <main className="min-h-screen bg-cloud">
        <div className="mx-auto max-w-xl px-4 py-16 text-center">
          <h1 className="text-2xl font-black text-navy-950">La compra en línea está en pausa</h1>
          <p className="mt-3 text-slate-600">
            Estamos actualizando nuestro catálogo y precios. Mientras tanto te cotizamos por WhatsApp
            y coordinamos el retiro en tu local más cercano.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <a
              href={buildQuoteUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-flame flex h-12 items-center justify-center rounded-xl px-6 font-bold text-white transition hover:opacity-90"
            >
              Cotizar por WhatsApp
            </a>
            <Link
              href="/"
              className="flex h-12 items-center justify-center rounded-xl border border-slate-300 px-6 font-bold text-slate-600 transition hover:border-electric-500 hover:text-navy-950"
            >
              Volver al inicio
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const locales = await prisma.local.findMany({
    where: { activo: true },
    orderBy: { nombre: "asc" },
    select: { codigo: true, nombre: true, comuna: true },
  });

  const paraForm: LocalCheckout[] = locales.map((l) => ({
    slug: CODIGO_A_SLUG[l.codigo] ?? l.codigo.toLowerCase(),
    nombre: l.nombre,
    comuna: l.comuna,
  }));

  return (
    <main className="min-h-screen bg-cloud">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <a href="/" className="text-sm font-semibold text-slate-500 hover:text-electric-600">
          ← Seguir comprando
        </a>
        <h1 className="mt-2 text-2xl font-black text-navy-950">Finalizar compra</h1>
        <p className="mb-6 mt-1 text-slate-500">
          Retiro gratis en tienda, o despacho a domicilio. Pagas con Webpay.
        </p>
        <CheckoutForm locales={paraForm} />
      </div>
    </main>
  );
}
