"use client";

import { useState } from "react";
import { CheckCircle2, CloudUpload, Loader2, X } from "lucide-react";
import {
  migrateGuestDataToSupabase,
  type GuestPendingSummary,
  type MigrationResult,
} from "@/lib/supabase/migration";

export default function MigrationBanner({
  userId,
  summary,
  onDismiss,
}: {
  userId: string;
  summary: GuestPendingSummary;
  onDismiss: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MigrationResult | null>(null);

  const runMigration = async () => {
    setBusy(true);
    setResult(null);
    const res = await migrateGuestDataToSupabase(userId);
    setBusy(false);
    setResult(res);
  };

  return (
    <div className="border-b border-violet-500/25 bg-violet-500/[0.08] px-4 py-2.5 text-xs text-violet-100 sm:px-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {result?.ok ? (
            <CheckCircle2 size={15} className="shrink-0 text-emerald-300" />
          ) : (
            <CloudUpload size={15} className="shrink-0 text-violet-300" />
          )}
          <span>
            {result?.ok
              ? `Synced ${result.migratedCount} local items to your cloud account. Local copies remain safely stored.`
              : result && !result.ok
                ? `Sync paused (${result.failedCount} failed, ${result.migratedCount} synced): ${result.errors[0] || "Check migrations."}`
                : `Save ${summary.total} local guest item${summary.total === 1 ? "" : "s"} (${summary.conversations} chats, ${summary.books} books, ${summary.images} images, ${summary.notes} notes) to your account?`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!result?.ok && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void runMigration()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1 font-medium text-white hover:bg-violet-500 disabled:opacity-60"
            >
              {busy && <Loader2 size={12} className="animate-spin" />}
              {result ? "Retry sync" : "Sync to Cloud"}
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="rounded p-1 text-gray-400 hover:text-white"
            aria-label="Keep local only"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
