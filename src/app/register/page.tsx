"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, User } from "lucide-react";
import AuthShell from "@/components/auth-shell";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

function strength(pw: string) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const pwStrength = useMemo(() => strength(password), [password]);
  const strengthLabel = ["Very weak", "Weak", "Okay", "Good", "Strong"][pwStrength];
  const strengthColor = ["bg-red-500", "bg-orange-500", "bg-amber-500", "bg-emerald-400", "bg-emerald-500"][pwStrength];

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    if (!name.trim()) return setError("Full name is required.");
    if (!email.trim()) return setError("Email address is required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (pwStrength < 2) return setError("Please choose a stronger password (mix letters and a number).");
    if (password !== confirm) return setError("Passwords do not match.");

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      return setError("Authentication is not configured. Check your Supabase environment variables.");
    }

    setLoading(true);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: name.trim(), onboarded: false },
        emailRedirectTo: origin ? `${origin}/auth/callback?next=/onboarding` : undefined,
      },
    });
    setLoading(false);

    if (signUpError) {
      const msg = signUpError.message?.toLowerCase() || "";
      if (msg.includes("already registered") || msg.includes("already exists")) {
        return setError("An account with this email already exists. Please log in instead.");
      }
      return setError(signUpError.message || "Unable to create account.");
    }

    if (data.session) {
      setMessage("Account created! Taking you to quick setup…");
      router.replace("/onboarding");
    } else {
      setMessage("Account created! Check your email to confirm your address before logging in.");
    }
  };

  return (
    <AuthShell title="Create your account" subtitle="Save your books, notes, and conversations across devices.">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {message && (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
            <span>{message}</span>
          </div>
        )}
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Full name</span>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 focus-within:border-orange-500 dark:border-white/10 dark:bg-[var(--background)]">
            <User size={16} className="text-[var(--muted)]" />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50 dark:placeholder:text-zinc-600"
            />
          </div>
        </label>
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
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Password</span>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 focus-within:border-orange-500 dark:border-white/10 dark:bg-[var(--background)]">
            <Lock size={16} className="text-[var(--muted)]" />
            <input
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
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
          {password && (
            <div className="mt-2 flex items-center gap-2 text-[11px] text-[var(--muted)]">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                <div className={`h-full ${strengthColor}`} style={{ width: `${(pwStrength / 4) * 100}%` }} />
              </div>
              <span className="tabular-nums">{strengthLabel}</span>
            </div>
          )}
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">Confirm password</span>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 focus-within:border-orange-500 dark:border-white/10 dark:bg-[var(--background)]">
            <Lock size={16} className="text-[var(--muted)]" />
            <input
              type={show ? "text" : "password"}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Repeat your password"
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50 dark:placeholder:text-zinc-600"
            />
          </div>
        </label>
        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-orange-600 disabled:opacity-60"
        >
          {loading && <Loader2 size={16} className="animate-spin" />} Create account
        </button>
        <p className="pt-2 text-center text-sm text-[var(--muted)]">
          Already have an account?{" "}
          <Link href="/login" prefetch={false} className="font-medium text-orange-600 hover:text-orange-500 dark:text-orange-400">
            Sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
