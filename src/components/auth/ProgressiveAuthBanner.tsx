"use client";

import Link from "next/link";
import { LogIn, Sparkles, UserPlus, X } from "lucide-react";

export default function ProgressiveAuthBanner({
  messageCount,
  onMaybeLater,
}: {
  messageCount: number;
  onMaybeLater: () => void;
}) {
  return (
    <div
      role="region"
      aria-label="Save your RecallRead AI progress"
      className="mx-auto mb-2 w-full max-w-[820px] px-4 sm:px-6"
    >
      <div className="flex flex-col gap-3 rounded-2xl border border-violet-500/30 bg-[#141826]/95 p-4 shadow-lg shadow-violet-950/30">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
            <Sparkles size={17} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium leading-5 text-white">
              Enjoying RecallRead AI? Create a free account to save your conversations, books and learning progress.
            </p>
            <p className="mt-1 text-[11px] leading-4 text-gray-400">
              You&apos;ve sent {messageCount} guest messages. Guest history is saved in this browser only — you can keep chatting right away.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:pl-12">
          <button
            type="button"
            disabled
            title="Configure Google OAuth credentials in Supabase Dashboard to enable"
            className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-gray-500"
          >
            Continue with Google (OAuth pending)
          </button>
          <Link
            href="/register"
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-violet-500"
          >
            <UserPlus size={13} /> Sign up with Email
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 text-xs text-gray-200 transition hover:bg-white/[0.06]"
          >
            <LogIn size={13} /> Login
          </Link>
          <button
            type="button"
            onClick={onMaybeLater}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs text-gray-400 transition hover:bg-white/[0.06] hover:text-gray-200"
          >
            <X size={13} /> Maybe Later
          </button>
        </div>
      </div>
    </div>
  );
}
