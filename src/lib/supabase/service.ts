// Server-only: service-role Supabase client. Bypasses RLS, so it must never reach the browser.
// The service key is read only here and is never returned in any response or log.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const PDF_BUCKET = "pdf-documents";
export const CHAT_IMAGES_BUCKET = "chat-images";

let cached: SupabaseClient | null = null;

export function getServiceSupabase(): SupabaseClient {
  if (typeof window !== "undefined") {
    throw new Error("Service-role Supabase client must not be used in the browser.");
  }
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    throw new ServiceConfigError();
  }

  cached = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return cached;
}

export class ServiceConfigError extends Error {
  constructor() {
    super("Document storage is not configured on the server.");
    this.name = "ServiceConfigError";
  }
}
