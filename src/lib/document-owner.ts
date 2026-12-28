// Server-only: resolves the owner of PDF documents.
// Authenticated Supabase users resolve to `user:<user_id>`.
// Unauthenticated guests resolve to `guest:<sha256(rr_guest_session)>`.
import { createHash, randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const GUEST_SESSION_COOKIE = "rr_guest_session";
const GUEST_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/; // base64url of 32 random bytes

export type DocumentOwner = {
  ownerKey: string;
  ownerKind: "user" | "guest";
  userId?: string;
  guestOwnerKey?: string | null;
  // Set only when the request had no valid session. The route must attach it to its response.
  issuedToken: string | null;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function guestOwnerKeyFromToken(token: string): string {
  return `guest:${hashToken(token)}`;
}

/**
 * Synchronous guest-only resolver (kept for unit tests or legacy callers).
 */
export function resolveDocumentOwner(request: NextRequest): DocumentOwner {
  const existing = request.cookies.get(GUEST_SESSION_COOKIE)?.value ?? "";
  if (TOKEN_PATTERN.test(existing)) {
    return {
      ownerKey: guestOwnerKeyFromToken(existing),
      ownerKind: "guest",
      issuedToken: null,
    };
  }
  const token = randomBytes(32).toString("base64url");
  return {
    ownerKey: guestOwnerKeyFromToken(token),
    ownerKind: "guest",
    issuedToken: token,
  };
}

/**
 * Resolves the authenticated Supabase user first (`user:<id>`), falling back
 * to the verified `rr_guest_session` cookie (`guest:<hash>`) when unauthenticated.
 */
export async function resolveAuthenticatedDocumentOwner(
  request: NextRequest,
): Promise<DocumentOwner> {
  const existingGuest = request.cookies.get(GUEST_SESSION_COOKIE)?.value ?? "";
  const guestOwnerKey = TOKEN_PATTERN.test(existingGuest)
    ? guestOwnerKeyFromToken(existingGuest)
    : null;

  try {
    const supabase = await getSupabaseServerClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user?.id) {
        return {
          ownerKey: `user:${user.id}`,
          ownerKind: "user",
          userId: user.id,
          guestOwnerKey,
          issuedToken: null,
        };
      }
    }
  } catch {
    // Fall back to guest session if auth lookup fails.
  }

  return resolveDocumentOwner(request);
}

export function applyGuestSessionCookie(
  response: NextResponse,
  owner: DocumentOwner,
): void {
  if (!owner.issuedToken) return;
  response.cookies.set(GUEST_SESSION_COOKIE, owner.issuedToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GUEST_SESSION_MAX_AGE_SECONDS,
  });
}
