import { isGuestStorageScope, scopedStorageKey } from "@/lib/storage-scope";

export type CloudSyncStatus =
  | "idle"
  | "saving"
  | "synced"
  | "offline"
  | "pending"
  | "error";

export interface SyncMutation {
  id: string;
  domain:
    | "notes"
    | "flashcards"
    | "quizzes"
    | "quizAttempts"
    | "studyMaterials"
    | "conversations"
    | "preferences";
  op: "upsert" | "delete";
  recordId: string;
  payload?: unknown;
  updatedAt: string;
}

const SYNC_QUEUE_KEY = "recallread.sync-queue.v1";

type Listener = (status: CloudSyncStatus) => void;
const listeners = new Set<Listener>();
let currentStatus: CloudSyncStatus = "idle";

export function getCloudSyncStatus(): CloudSyncStatus {
  return currentStatus;
}

export function setCloudSyncStatus(next: CloudSyncStatus): void {
  currentStatus = next;
  for (const fn of listeners) {
    fn(next);
  }
}

export function subscribeCloudSyncStatus(fn: Listener): () => void {
  listeners.add(fn);
  fn(currentStatus);
  return () => {
    listeners.delete(fn);
  };
}

export function readSyncQueue(): SyncMutation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(SYNC_QUEUE_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SyncMutation[]) : [];
  } catch {
    return [];
  }
}

function writeSyncQueue(queue: SyncMutation[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(scopedStorageKey(SYNC_QUEUE_KEY), JSON.stringify(queue));
  } catch {
    // ignore quota errors
  }
}

export function enqueueSyncMutation(mutation: SyncMutation): void {
  const queue = readSyncQueue().filter(
    (m) => !(m.domain === mutation.domain && m.recordId === mutation.recordId),
  );
  queue.push(mutation);
  writeSyncQueue(queue);

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    setCloudSyncStatus("offline");
    return;
  }
  setCloudSyncStatus("pending");
  void flushSyncQueue();
}

let flushing = false;

export async function flushSyncQueue(): Promise<{
  flushed: number;
  remaining: number;
}> {
  if (flushing || typeof window === "undefined") {
    return { flushed: 0, remaining: readSyncQueue().length };
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    setCloudSyncStatus("offline");
    return { flushed: 0, remaining: readSyncQueue().length };
  }

  const queue = readSyncQueue();
  if (queue.length === 0) {
    setCloudSyncStatus(isGuestStorageScope() ? "idle" : "synced");
    return { flushed: 0, remaining: 0 };
  }

  flushing = true;
  setCloudSyncStatus("saving");

  try {
    const res = await fetch("/api/sync/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mutations: queue }),
    });

    if (res.status === 401) {
      // Guest user: keep local-only without erroring.
      setCloudSyncStatus("idle");
      return { flushed: 0, remaining: queue.length };
    }

    if (!res.ok) {
      setCloudSyncStatus("error");
      return { flushed: 0, remaining: queue.length };
    }

    writeSyncQueue([]);
    setCloudSyncStatus("synced");
    return { flushed: queue.length, remaining: 0 };
  } catch {
    setCloudSyncStatus(
      typeof navigator !== "undefined" && !navigator.onLine
        ? "offline"
        : "error",
    );
    return { flushed: 0, remaining: queue.length };
  } finally {
    flushing = false;
  }
}

/**
 * Conflict-safe merge by `id` and `updatedAt` (newer timestamp wins).
 */
export function mergeByUpdatedAt<
  T extends { id: string; updatedAt?: string; createdAt?: string },
>(localItems: T[], remoteItems: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of localItems) {
    map.set(item.id, item);
  }
  for (const remote of remoteItems) {
    const local = map.get(remote.id);
    if (!local) {
      map.set(remote.id, remote);
      continue;
    }
    const localTs = local.updatedAt ?? local.createdAt ?? "";
    const remoteTs = remote.updatedAt ?? remote.createdAt ?? "";
    if (remoteTs >= localTs) {
      map.set(remote.id, remote);
    }
  }
  return Array.from(map.values());
}
