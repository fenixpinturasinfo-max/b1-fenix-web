import { SiteRoot } from "@/components/ui/SiteRoot";

/** El checkout respeta el modo claro/oscuro elegido en la portada. */
export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return <SiteRoot>{children}</SiteRoot>;
}
