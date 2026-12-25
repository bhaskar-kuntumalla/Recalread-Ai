"use client";

import Link from "next/link";
import { useState } from "react";
import { Mail, Loader2, ArrowLeft, CheckCircle2 } from "lucide-react";
import AuthShell from "@/components/auth-shell";
import { mockResetPassword } from "@/lib/auth";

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
    setLoading(true);
    await new Promise((r) => setTimeout(r, 800));
    const res = mockResetPassword(email);
    setLoading(false);
    if (!res.ok) return setError(res.error || "Something went wrong.");
    setSent(true);
  };

  return (
    <AuthShell title="Reset your password" subtitle="Enter your email and we’ll send you a reset link.">
      {sent ? (
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400"><CheckCircle2 size={28} /></div>
          <h2 className="mt-5 text-lg font-semibold">Check your email</h2>
          <p className="mt-3 text-sm leading-7 text-gray-400">
            If an account exists for <span className="text-gray-200">{email}</span>, a password reset link has been sent.
          </p>
          <p className="mt-3 text-xs text-gray-500">Demo note: no real email is sent in this prototype.</p>
          <div className="mt-6 space-y-3">
            <button onClick={() => { setSent(false); }} className="w-full rounded-xl border border-white/10 px-4 py-3 text-sm text-gray-300 hover:bg-white/5">Use a different email</button>
            <Link href="/login" className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-medium hover:bg-violet-500"><ArrowLeft size={16} /> Back to login</Link>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>}
          <label className="block">
            <span className="mb-2 block text-xs text-gray-400">Email address</span>
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 focus-within:border-violet-500/50">
              <Mail size={16} className="text-gray-500" />
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="w-full bg-transparent text-sm outline-none placeholder:text-gray-600" />
            </div>
          </label>
          <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-medium text-white transition hover:bg-violet-500 disabled:opacity-60">
            {loading && <Loader2 size={16} className="animate-spin" />} Send reset link
          </button>
          <Link href="/login" className="flex items-center justify-center gap-2 pt-2 text-sm text-gray-400 hover:text-white"><ArrowLeft size={15} /> Back to login</Link>
          <p className="text-center text-[11px] text-gray-600">Demo note: this is a mock password recovery flow.</p>
        </form>
      )}
    </AuthShell>
  );
}
