"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import AuthShell from "@/components/auth-shell";
import { markVisitorEnteredChat } from "@/lib/guest-auth";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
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
      return setError("Supabase is not configured. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
    }

    setLoading(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (signInError) {
      return setError(signInError.message || "Unable to sign in.");
    }

    markVisitorEnteredChat();
    setSuccess("Signed in successfully. Redirecting to your workspace...");
    setTimeout(() => router.push("/"), 500);
  };

  return (
    <AuthShell title="Welcome back" subtitle="Log in with your email and password to sync across devices.">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            {success}
          </div>
        )}
        <label className="block">
          <span className="mb-2 block text-xs text-gray-400">Email address</span>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 focus-within:border-violet-500/50">
            <Mail size={16} className="text-gray-500" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full bg-transparent text-sm outline-none placeholder:text-gray-600"
            />
          </div>
        </label>
        <label className="block">
          <span className="mb-2 block text-xs text-gray-400">Password</span>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 focus-within:border-violet-500/50">
            <Lock size={16} className="text-gray-500" />
            <input
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full bg-transparent text-sm outline-none placeholder:text-gray-600"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="text-gray-500 hover:text-gray-300"
              aria-label={show ? "Hide password" : "Show password"}
            >
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>
        <div className="flex items-center justify-end gap-3 text-sm">
          <Link href="/forgot-password" className="text-violet-400 hover:text-violet-300">
            Forgot password?
          </Link>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-medium text-white transition hover:bg-violet-500 disabled:opacity-60"
        >
          {loading && <Loader2 size={16} className="animate-spin" />} Log in
        </button>

        <button
          type="button"
          disabled
          className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs text-gray-500"
          title="Configure Google OAuth credentials in Supabase Dashboard to enable"
        >
          Continue with Google (awaiting OAuth setup)
        </button>

        <p className="pt-2 text-center text-sm text-gray-400">
          Don&apos;t have an account?{" "}
          <Link href="/register" className="font-medium text-violet-400 hover:text-violet-300">
            Create one
          </Link>
        </p>
        <p className="text-center text-xs text-gray-500">
          Or{" "}
          <Link href="/" className="underline hover:text-gray-300">
            continue in guest mode
          </Link>{" "}
          (stored locally in this browser).
        </p>
      </form>
    </AuthShell>
  );
}
