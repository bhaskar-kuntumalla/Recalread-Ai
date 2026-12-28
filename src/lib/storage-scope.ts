"use client";

/**
 * Tracks the active storage namespace ("guest" or Supabase user.id) so local
 * caches are strictly isolated per account and never leak across sign-out or
 * account switches.
 */
let activeStorageScope = "guest";

export function getActiveStorageScope(): string {
  return activeStorageScope;
}

export function setActiveStorageScope(userId: string | null | undefined): string {
  const next = typeof userId === "string" && userId.trim() ? userId.trim() : "guest";
  activeStorageScope = next;
  return next;
}

export function isGuestStorageScope(): boolean {
  return activeStorageScope === "guest";
}

export function scopedStorageKey(baseKey: string, scopeOverride?: string): string {
  const scope = scopeOverride ?? activeStorageScope;
  return scope === "guest" ? baseKey : `${baseKey}.${scope}`;
}
