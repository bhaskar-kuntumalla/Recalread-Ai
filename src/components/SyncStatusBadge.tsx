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
      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-gray-300"
      role="status"
      aria-live="polite"
    >
      {status === "saving" && (
        <>
          <Loader2 size={12} className="animate-spin text-violet-400" />
          <span>Saving...</span>
        </>
      )}
      {status === "synced" && (
        <>
          <Cloud size={12} className="text-emerald-400" />
          <span>Synced</span>
        </>
      )}
      {status === "offline" && (
        <>
          <CloudOff size={12} className="text-amber-400" />
          <span>Offline — changes saved locally</span>
        </>
      )}
      {status === "pending" && (
        <>
          <RefreshCw size={12} className="text-violet-300" />
          <span>Sync pending</span>
        </>
      )}
      {status === "error" && (
        <>
          <RefreshCw size={12} className="text-red-400" />
          <span>Sync failed — retrying</span>
        </>
      )}
    </div>
  );
}
