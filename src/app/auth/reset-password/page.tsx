"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCircle2, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import AuthShell from "@/components/auth-shell";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (password !== confirm) return setError("Passwords do not match.");

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return setError("Supabase authentication is not configured.");

    setLoading(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (updateError) return setError(updateError.message);
    setDone(true);
    setTimeout(() => router.push("/"), 1200);
  };

  return (
    <AuthShell title="Set a new password" subtitle="Choose a strong password for your RecallRead AI account.">
      {done ? (
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400">
            <CheckCircle2 size={28} />
          </div>
          <h2 className="mt-4 text-lg font-semibold">Password updated</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Redirecting you back to RecallRead AI...</p>
          <Link href="/" className="mt-5 inline-flex rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-orange-500">
            Go to Workspace
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          <label className="block">
            <span className="mb-2 block text-xs text-[var(--muted)]">New password</span>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 focus-within:border-orange-500/50">
              <Lock size={16} className="text-[var(--muted)]" />
              <input
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--muted)]/75"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="text-[var(--muted)] hover:text-[var(--foreground)]"
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
          <label className="block">
            <span className="mb-2 block text-xs text-[var(--muted)]">Confirm new password</span>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 focus-within:border-orange-500/50">
              <Lock size={16} className="text-[var(--muted)]" />
              <input
                type={show ? "text" : "password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat new password"
                className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--muted)]/75"
              />
            </div>
          </label>
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3 text-sm font-medium text-white transition hover:bg-orange-500 disabled:opacity-60"
          >
            {loading && <Loader2 size={16} className="animate-spin" />} Update password
          </button>
        </form>
      )}
    </AuthShell>
  );
}
