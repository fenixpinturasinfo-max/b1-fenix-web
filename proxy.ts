import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sesionVigente, verifySessionToken } from "@/lib/auth/session";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionToken(token) : null;

  // Rutas protegidas. Acá basta la firma: cada página y Server Action vuelve a validar
  // contra la base con `getSession`.
  if (pathname.startsWith("/dashboard")) {
    if (!session) {
      const res = NextResponse.redirect(new URL("/login", request.url));
      if (token) res.cookies.delete(SESSION_COOKIE);
      return res;
    }
  }

  // Si ya tiene sesión, no mostrar login. Se confirma contra la base: un usuario
  // desactivado con la cookie aún firmada rebotaría entre /login y /dashboard.
  if (pathname === "/login" && session) {
    if (await sesionVigente(session)) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
    const res = NextResponse.next();
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/login"],
};
