// Honest Supabase configuration status helper.
// Never hardcodes secrets, URLs, or keys, and never fakes cloud auth/sync.

export type SupabaseStatus = {
  configured: boolean;
  missingEnvVars: string[];
  message: string;
};

export function getSupabaseStatus(): SupabaseStatus {
  const hasUrl = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim());
  const hasAnon = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim());
  const missing: string[] = [];
  if (!hasUrl) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!hasAnon) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");

  if (missing.length === 0) {
    return {
      configured: true,
      missingEnvVars: [],
      message: "Supabase environment variables are configured.",
    };
  }
  return {
    configured: false,
    missingEnvVars: missing,
    message: `Cloud auth and cross-device sync require Supabase configuration (${missing.join(", ")}). Guest mode continues working locally in this browser.`,
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseStatus().configured;
}
