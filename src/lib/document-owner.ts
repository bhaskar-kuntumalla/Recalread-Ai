// Server-only: resolves the owner of PDF documents from a server-issued guest session cookie.
// The client never supplies an owner ID. Only a SHA-256 hash of the token is stored in the DB.
import { createHash, randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const GUEST_SESSION_COOKIE = "rr_guest_session";
const GUEST_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/; // base64url of 32 random bytes

export type DocumentOwner = {
  ownerKey: string;
  ownerKind: "guest";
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
 * Reads the guest session cookie. A missing or malformed cookie yields a new token,
 * which the caller must store with applyGuestSessionCookie on its response.
 */
export function resolveDocumentOwner(request: NextRequest): DocumentOwner {
  const existing = request.cookies.get(GUEST_SESSION_COOKIE)?.value ?? "";
  if (TOKEN_PATTERN.test(existing)) {
    return { ownerKey: guestOwnerKeyFromToken(existing), ownerKind: "guest", issuedToken: null };
  }
  const token = randomBytes(32).toString("base64url");
  return { ownerKey: guestOwnerKeyFromToken(token), ownerKind: "guest", issuedToken: token };
}

export function applyGuestSessionCookie(response: NextResponse, owner: DocumentOwner): void {
  if (!owner.issuedToken) return;
  response.cookies.set(GUEST_SESSION_COOKIE, owner.issuedToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GUEST_SESSION_MAX_AGE_SECONDS,
  });
}
