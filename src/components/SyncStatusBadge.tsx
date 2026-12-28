"use client";

import { useEffect, useState } from "react";
import { Cloud, CloudOff, Loader2, RefreshCw } from "lucide-react";
import {
  flushSyncQueue,
  getCloudSyncStatus,
  subscribeCloudSyncStatus,
  type CloudSyncStatus,
} from "@/lib/cloud-sync";

export default function SyncStatusBadge() {
  const [status, setStatus] = useState<CloudSyncStatus>(() =>
    getCloudSyncStatus(),
  );

  useEffect(() => {
    const unsub = subscribeCloudSyncStatus(setStatus);
    const onOnline = () => void flushSyncQueue();
    const onOffline = () => setStatus("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      unsub();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  if (status === "idle") return null;

  return (
    <div
      className="inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
      role="status"
      aria-live="polite"
    >
      {status === "saving" && (
        <>
          <Loader2 size={12} className="animate-spin text-orange-500" />
          <span>Saving…</span>
        </>
      )}
      {status === "synced" && (
        <>
          <Cloud size={12} className="text-emerald-500" />
          <span>Synced</span>
        </>
      )}
      {status === "offline" && (
        <>
          <CloudOff size={12} className="text-amber-500" />
          <span>Offline</span>
        </>
      )}
      {status === "pending" && (
        <>
          <RefreshCw size={12} className="text-orange-500" />
          <span>Pending</span>
        </>
      )}
      {status === "error" && (
        <button
          type="button"
          onClick={() => void flushSyncQueue()}
          className="inline-flex items-center gap-1.5 text-red-600 hover:underline dark:text-red-400"
        >
          <RefreshCw size={12} />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}
