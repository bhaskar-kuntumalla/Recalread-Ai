import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/chat",
  "/library",
  "/books",
  "/images",
  "/history",
  "/onboarding",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isAuthEntryPath(pathname: string): boolean {
  return pathname === "/login" || pathname === "/register";
}

function buildLoginRedirect(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const nextPath = `${pathname}${search}`;
  const loginUrl = new URL("/login", request.url);
  if (nextPath && nextPath !== "/" && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
    loginUrl.searchParams.set("next", nextPath);
  }
  return NextResponse.redirect(loginUrl);
}

// Next.js 16 proxy convention (replaces deprecated middleware.ts).
// Enforces mandatory Supabase authentication on protected app routes and
// redirects authenticated users away from /login and /register to /dashboard.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // API routes return JSON 401 themselves — never HTML-redirect them.
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  // Fail closed when Supabase is not configured: block protected app pages.
  if (!url || !anonKey) {
    if (isProtectedPath(pathname)) {
      return buildLoginRedirect(request);
    }
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  let isAuthenticated = false;

  try {
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = Boolean(user?.id);
  } catch {
    isAuthenticated = false;
  }

  if (!isAuthenticated && isProtectedPath(pathname)) {
    return buildLoginRedirect(request);
  }

  if (isAuthenticated && (pathname === "/" || isAuthEntryPath(pathname))) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|pdf.worker.min.mjs|assets/|brand/|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)",
  ],
};
