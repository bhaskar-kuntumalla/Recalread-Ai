"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import AuthShell from "@/components/auth-shell";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return "/dashboard";
  if (raw === "/login" || raw === "/register") return "/dashboard";
  return raw;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const callbackError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(
    callbackError === "auth_callback_failed"
      ? "Email confirmation link expired or failed. Please try signing in again."
      : ""
  );
  const [success, setSuccess] = useState("");

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!email.trim()) return setError("Email address is required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Enter a valid email address.");
    if (!password) return setError("Password is required.");

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      return setError("Authentication is not configured. Check your Supabase environment variables.");
    }

    setLoading(true);
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (signInError) {
      const msg = signInError.message?.toLowerCase() || "";
      if (msg.includes("email not confirmed")) {
        return setError("Please confirm your email address first using the link we sent to your inbox.");
      }
      if (msg.includes("invalid login credentials")) {
        return setError("Incorrect email or password. Please check your credentials and try again.");
      }
      return setError(signInError.message || "Unable to sign in.");
    }

    const onboarded = (data.user?.user_metadata as Record<string, unknown> | undefined)?.onboarded === true;
    const destination = onboarded ? nextPath : "/onboarding";
    setSuccess("Signed in successfully. Redirecting…");
    router.replace(destination);
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {success}
        </div>
      )}
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Email address</span>
        <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 focus-within:border-orange-500 dark:border-white/10 dark:bg-[var(--background)]">
          <Mail size={16} className="text-[var(--muted)]" />
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50 dark:placeholder:text-zinc-600"
          />
        </div>
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Password</span>
        <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 focus-within:border-orange-500 dark:border-white/10 dark:bg-[var(--background)]">
          <Lock size={16} className="text-[var(--muted)]" />
          <input
            type={show ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50 dark:placeholder:text-zinc-600"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="text-[var(--muted)] hover:text-zinc-700 dark:hover:text-zinc-200"
            aria-label={show ? "Hide password" : "Show password"}
          >
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </label>
      <div className="flex items-center justify-end text-xs">
        <Link href="/forgot-password" className="font-medium text-orange-600 hover:text-orange-500 dark:text-orange-400">
          Forgot password?
        </Link>
      </div>
      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-orange-600 disabled:opacity-60"
      >
        {loading && <Loader2 size={16} className="animate-spin" />} Log in
      </button>

      <p className="pt-2 text-center text-sm text-[var(--muted)]">
        Don&apos;t have an account?{" "}
        <Link href="/register" prefetch={false} className="font-medium text-orange-600 hover:text-orange-500 dark:text-orange-400">
          Create one
        </Link>
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthShell title="Welcome back" subtitle="Log in to access your books, notes, flashcards, and conversations.">
      <Suspense fallback={<div className="py-8 text-center text-sm text-[var(--muted)]">Loading…</div>}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
