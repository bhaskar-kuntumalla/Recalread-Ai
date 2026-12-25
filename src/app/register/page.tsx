"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Eye, EyeOff, Loader2, Mail, Lock, User, CheckCircle2 } from "lucide-react";
import AuthShell from "@/components/auth-shell";
import { mockSignUp } from "@/lib/auth";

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
  const [agree, setAgree] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const pwStrength = useMemo(() => strength(password), [password]);
  const strengthLabel = ["Very weak", "Weak", "Okay", "Good", "Strong"][pwStrength];
  const strengthColor = ["bg-red-500", "bg-orange-500", "bg-amber-500", "bg-emerald-400", "bg-emerald-500"][pwStrength];

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) return setError("Full name is required.");
    if (!email.trim()) return setError("Email address is required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (pwStrength < 2) return setError("Please choose a stronger password (use letters and a number).");
    if (password !== confirm) return setError("Passwords do not match.");
    if (!agree) return setError("Please accept the Terms and Privacy Policy to continue.");
    setLoading(true);
    await new Promise((r) => setTimeout(r, 800));
    const res = mockSignUp({ name, email, password });
    setLoading(false);
    if (!res.ok) return setError(res.error || "Unable to create account.");
    setSuccess(true);
    setTimeout(() => router.push("/onboarding"), 900);
  };

  return (
    <AuthShell title="Create your account" subtitle="Start building a learning system that helps you remember.">
      <form onSubmit={onSubmit} className="space-y-4">
        {error && <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>}
        {success && <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300"><CheckCircle2 size={16} /> Account created! Taking you to onboarding...</div>}
        <label className="block">
          <span className="mb-2 block text-xs text-gray-400">Full name</span>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 focus-within:border-violet-500/50">
            <User size={16} className="text-gray-500" />
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="w-full bg-transparent text-sm outline-none placeholder:text-gray-600" />
          </div>
        </label>
        <label className="block">
          <span className="mb-2 block text-xs text-gray-400">Email address</span>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 focus-within:border-violet-500/50">
            <Mail size={16} className="text-gray-500" />
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="w-full bg-transparent text-sm outline-none placeholder:text-gray-600" />
          </div>
        </label>
        <label className="block">
          <span className="mb-2 block text-xs text-gray-400">Password</span>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 focus-within:border-violet-500/50">
            <Lock size={16} className="text-gray-500" />
            <input type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Create a password" className="w-full bg-transparent text-sm outline-none placeholder:text-gray-600" />
            <button type="button" onClick={() => setShow((s) => !s)} className="text-gray-500 hover:text-gray-300" aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
          {password && (
            <div className="mt-2">
              <div className="flex gap-1">{[0,1,2,3].map((i) => <div key={i} className={`h-1 flex-1 rounded-full ${i < pwStrength ? strengthColor : "bg-white/10"}`} />)}</div>
              <p className="mt-1 text-[11px] text-gray-500">Password strength: <span className="text-gray-300">{strengthLabel}</span></p>
            </div>
          )}
        </label>
        <label className="block">
          <span className="mb-2 block text-xs text-gray-400">Confirm password</span>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0f131b] px-4 py-3 focus-within:border-violet-500/50">
            <Lock size={16} className="text-gray-500" />
            <input type={show ? "text" : "password"} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Confirm your password" className="w-full bg-transparent text-sm outline-none placeholder:text-gray-600" />
          </div>
        </label>
        <label className="flex items-start gap-2 text-sm text-gray-400">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-white/20 bg-transparent accent-violet-600" />
          <span>I agree to the <span className="text-gray-200">Terms of Service</span> and <span className="text-gray-200">Privacy Policy</span>.</span>
        </label>
        <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-medium text-white transition hover:bg-violet-500 disabled:opacity-60">
          {loading && <Loader2 size={16} className="animate-spin" />} Create account
        </button>
        <div className="relative py-2"><div className="absolute inset-0 flex items-center"><div className="w-full border-t border-white/10" /></div><div className="relative flex justify-center"><span className="bg-[#121620] px-3 text-xs text-gray-500">or</span></div></div>
        <button type="button" onClick={() => setError("Google sign-in will be available when real authentication is connected.")} className="flex w-full items-center justify-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-sm text-gray-200 hover:bg-white/[0.05]">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC5E" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
          Continue with Google
        </button>
        <p className="pt-2 text-center text-sm text-gray-500">Already have an account? <Link href="/login" className="text-violet-400 hover:text-violet-300">Log in</Link></p>
        <p className="text-center text-[11px] text-gray-600">Demo note: this is mock sign-up for the frontend prototype.</p>
      </form>
    </AuthShell>
  );
}
