"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import AuthShell from "@/components/auth-shell";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email.trim()) return setError("Email address is required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Enter a valid email address.");

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      return setError("Supabase is not configured. Check your environment variables.");
    }

    setLoading(true);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: origin ? `${origin}/auth/callback?next=/auth/reset-password` : undefined,
    });
    setLoading(false);

    if (resetError) return setError(resetError.message || "Could not send reset email.");
    setSent(true);
  };

  return (
    <AuthShell title="Reset your password" subtitle="Enter your email and we'll send you a reset link.">
      {sent ? (
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400">
            <CheckCircle2 size={28} />
          </div>
          <h2 className="mt-5 text-lg font-semibold">Check your email</h2>
          <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
            If an account exists for <span className="text-[var(--foreground)]">{email}</span>, a password reset link has been sent.
          </p>
          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={() => setSent(false)}
              className="w-full rounded-xl border border-[var(--border)] px-4 py-3 text-sm text-[var(--foreground)]/85 hover:bg-[var(--surface-elevated)]"
            >
              Use a different email
            </button>
            <Link
              href="/login"
              prefetch={false}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-orange-600"
            >
              <ArrowLeft size={16} /> Back to sign in
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Email address</span>
            <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 focus-within:border-orange-500 dark:border-white/10 dark:bg-[var(--background)]">
              <Mail size={16} className="text-[var(--muted)]" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50 dark:placeholder:text-zinc-600"
              />
            </div>
          </label>
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-orange-600 disabled:opacity-60"
          >
            {loading && <Loader2 size={16} className="animate-spin" />} Send reset link
          </button>
          <Link href="/login" prefetch={false} className="flex items-center justify-center gap-2 pt-2 text-sm text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50">
            <ArrowLeft size={15} /> Back to sign in
          </Link>
        </form>
      )}
    </AuthShell>
  );
}
