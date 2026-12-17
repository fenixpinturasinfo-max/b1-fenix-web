import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const SITIO = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");

export const metadata: Metadata = {
  // Con la URL pública, Next arma URLs absolutas para la vista previa al compartir el enlace
  ...(SITIO ? { metadataBase: new URL(SITIO) } : {}),
  title: "Pinturas Fenix | Pintura automotriz y decorativa en San Bernardo, Buin y Rancagua",
  description:
    "Pintura automotriz igualada al instante y pintura decorativa para el hogar. Sikkens, Sherwin-Williams, 3M, Glasurit y más. Cotiza por WhatsApp y retira en San Bernardo, Buin o Rancagua.",
  keywords: [
    "pintura automotriz",
    "pintura decorativa",
    "igualación de color",
    "lacas",
    "primers",
    "detailing",
    "San Bernardo",
    "Buin",
    "Rancagua",
    "Sikkens",
  ],
  icons: {
    icon: "/logo-fenix.png?v=2",
    apple: "/logo-fenix.png?v=2",
  },
  openGraph: {
    title: "Pinturas Fenix | Pintura automotriz y decorativa",
    description:
      "Igualamos el color exacto de tu auto. Pinturas, insumos y accesorios en San Bernardo, Buin y Rancagua.",
    locale: "es_CL",
    type: "website",
    siteName: "Pinturas Fenix",
    images: [{ url: "/logo-fenix.png?v=2", alt: "Pinturas Fenix" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
