// Server-only: resolves the authenticated Supabase owner of documents and user data.
// Guest mode is disabled — unauthenticated requests are rejected with HTTP 401.
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const GUEST_SESSION_COOKIE = "rr_guest_session";

export type DocumentOwner = {
  ownerKey: string;
  ownerKind: "user";
  userId: string;
  guestOwnerKey?: null;
  issuedToken: null;
};

/**
 * Resolves the authenticated Supabase user (`user:<id>`), or returns null if unauthenticated.
 */
export async function resolveAuthenticatedDocumentOwner(
  _request?: NextRequest,
): Promise<DocumentOwner | null> {
  void _request;
  try {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return null;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user?.id) {
      return {
        ownerKey: `user:${user.id}`,
        ownerKind: "user",
        userId: user.id,
        guestOwnerKey: null,
        issuedToken: null,
      };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Strictly requires a verified Supabase session for API routes.
 * Returns HTTP 401 Unauthorized JSON response if unauthenticated.
 */
export async function requireAuthenticatedUser(
  request?: NextRequest,
): Promise<
  | { ok: true; owner: DocumentOwner }
  | { ok: false; response: NextResponse }
> {
  const owner = await resolveAuthenticatedDocumentOwner(request);
  if (!owner) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Authentication required. Please sign in to continue." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
  return { ok: true, owner };
}

/**
 * No-op retained for compatibility after removing guest sessions.
 */
export function applyGuestSessionCookie(
  _response: NextResponse,
  _owner: DocumentOwner | null,
): void {
  void _response;
  void _owner;
}
