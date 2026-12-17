"use client";

import { useState } from "react";
import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { CartButton } from "@/features/cart/components/CartButton";
import { SearchBar } from "@/features/catalog/components/SearchBar";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import type { Product } from "@/features/catalog/types";
import { IconoWhatsApp } from "@/components/ui/IconoWhatsApp";
import { buildQuoteUrl } from "@/lib/whatsapp";
import { IconoInstagram } from "@/components/ui/IconoInstagram";
import { INSTAGRAM_URL, INSTAGRAM_USUARIO } from "@/lib/redes";
import { NavPrincipal, type LinkNav, type LocalNav } from "./NavPrincipal";

const linksConCatalogo: LinkNav[] = [
  { href: "#lineas", label: "Líneas" },
  { href: "#ofertas", label: "Ofertas" },
  { href: "#asistente", label: "Asistente" },
  { href: "#marcas", label: "Marcas" },
  { href: "#locales", label: "Locales" },
];

// Con el catálogo en pausa no hay líneas, ofertas ni asistente: el menú lleva a lo que sí
// hay en la página, y comprar se resuelve con el botón "Cotizar".
const linksSinCatalogo: LinkNav[] = [
  { href: "#como-funciona", label: "Cómo funciona" },
  { href: "#marcas", label: "Marcas" },
  { href: "#locales", label: "Locales" },
  { href: "#contacto", label: "Contacto" },
];

export function Header({
  comunas = "San Bernardo y Buin",
  products,
  catalogoVisible = true,
  locales = [],
}: {
  comunas?: string;
  /** Para el panel "Locales" del menú (estado abierto/cerrado y "Cómo llegar"). */
  locales?: LocalNav[];
  products: Product[];
  /** Con el catálogo oculto no hay buscador, carro ni asistente de kits. */
  catalogoVisible?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const links = catalogoVisible ? linksConCatalogo : linksSinCatalogo;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-md">
      <div className="bg-electric-600 py-1.5 text-center text-xs font-semibold text-white sm:text-sm">
        <span aria-hidden="true">🏪 </span>
        {/* En teléfono, la versión corta cabe en una línea; las comunas ya están en "Locales" */}
        <span className="sm:hidden">Retiro en tienda · Pide por WhatsApp</span>
        <span className="hidden sm:inline">Retiro en tienda {comunas} · Pide por WhatsApp</span>
      </div>
      <Container className="flex h-16 items-center justify-between gap-4">
        <a href="#" className="flex items-center gap-2" aria-label="Pinturas Fenix, inicio">
          <span className="ring-flame flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-white">
            <Image
              src="/logo-fenix.png?v=2"
              alt=""
              width={40}
              height={40}
              className="h-full w-full object-cover"
            />
          </span>
          <span className="text-base font-black tracking-tight text-navy-950 sm:text-lg">
            PINTURAS <span className="text-fenix-600">FENIX</span>
          </span>
        </a>

        <NavPrincipal links={links} locales={locales} />

        {catalogoVisible && (
          <div className="hidden md:block">
            <SearchBar products={products} />
          </div>
        )}

        <div className="flex items-center gap-2">
          {/* En teléfono no cabe junto al carro y el menú: ahí va dentro del menú */}
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Instagram de Pinturas Fenix (${INSTAGRAM_USUARIO})`}
            title={`Síguenos en Instagram ${INSTAGRAM_USUARIO}`}
            className="hidden h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-[#d62976] hover:text-[#d62976] sm:flex"
          >
            <IconoInstagram size={20} />
          </a>
          <div className="hidden sm:block">
            <ThemeToggle rootId="site-root" className="h-11 w-11" />
          </div>
          <a
            href={buildQuoteUrl()}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Cotizar por WhatsApp"
            className="bg-flame flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-white shadow-glow transition hover:opacity-90 sm:px-4"
          >
            <IconoWhatsApp size={18} />
            {/* En teléfono, con el carro visible no cabe el texto: queda solo el ícono */}
            <span className={catalogoVisible ? "hidden sm:inline" : "inline"}>Cotizar</span>
          </a>
          {/* El acceso del equipo no es para clientes: en teléfono baja al menú */}
          <a
            href="/login"
            aria-label="Acceso equipo Fenix"
            title="Acceso equipo"
            className="hidden h-11 w-11 sm:flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-electric-500 hover:text-navy-950"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </a>
          {catalogoVisible && <CartButton />}
          <button
            type="button"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-navy-950 lg:hidden"
            aria-expanded={menuOpen}
            aria-label="Abrir menú"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {menuOpen ? (
                <path d="M6 6l12 12M6 18L18 6" />
              ) : (
                <path d="M3 6h18M3 12h18M3 18h18" />
              )}
            </svg>
          </button>
        </div>
      </Container>

      {menuOpen && (
        <nav className="border-t border-slate-200 bg-white lg:hidden" aria-label="Navegación móvil">
          <Container className="flex flex-col py-2">
            {catalogoVisible && (
              <div className="px-2 py-2 md:hidden">
                <SearchBar products={products} />
              </div>
            )}
            <div className="flex items-center justify-between px-2 py-2 sm:hidden">
              <span className="font-medium text-slate-600">Modo claro / oscuro</span>
              <ThemeToggle rootId="site-root" className="h-11 w-11" />
            </div>
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-2 py-3 font-medium text-slate-600 transition hover:bg-cloud hover:text-navy-950"
              >
                {l.label}
              </a>
            ))}
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-lg px-2 py-3 font-medium text-slate-600 transition hover:bg-cloud hover:text-navy-950 sm:hidden"
            >
              <IconoInstagram size={18} />
              Instagram {INSTAGRAM_USUARIO}
            </a>
            <a
              href="/login"
              className="rounded-lg px-2 py-3 font-medium text-slate-400 transition hover:bg-cloud hover:text-navy-950 sm:hidden"
            >
              Acceso equipo
            </a>
          </Container>
        </nav>
      )}
    </header>
  );
}
