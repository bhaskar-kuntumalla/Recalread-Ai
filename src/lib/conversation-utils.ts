import type { ConversationRecord } from "@/lib/repositories/types";

export const DEFAULT_CONVERSATION_TITLE = "New conversation";

export function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Fallback UUIDv4 generator for older non-secure contexts.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function deriveConversationTitle(firstMessage: string, maxLength = 56): string {
  const cleaned = firstMessage
    .replace(/\s+/g, " ")
    .replace(/[#>*_`~]+/g, "")
    .trim();
  if (!cleaned) return DEFAULT_CONVERSATION_TITLE;
  if (cleaned.length <= maxLength) return cleaned;
  const sliced = cleaned.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace >= Math.floor(maxLength * 0.5) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}...`;
}

export type DateBucket = "Today" | "Yesterday" | "Previous 7 Days" | "Older";

export const DATE_BUCKET_ORDER: DateBucket[] = [
  "Today",
  "Yesterday",
  "Previous 7 Days",
  "Older",
];

export function getDateBucket(isoDate: string, now: Date = new Date()): DateBucket {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "Older";

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfSevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;
  const ts = parsed.getTime();

  if (ts >= startOfToday) return "Today";
  if (ts >= startOfYesterday) return "Yesterday";
  if (ts >= startOfSevenDaysAgo) return "Previous 7 Days";
  return "Older";
}

export type GroupedConversations = {
  bucket: DateBucket;
  items: ConversationRecord[];
}[];

export function groupConversationsByDate(
  conversations: ConversationRecord[],
  now: Date = new Date()
): GroupedConversations {
  const buckets = new Map<DateBucket, ConversationRecord[]>();
  for (const b of DATE_BUCKET_ORDER) buckets.set(b, []);

  const sorted = [...conversations].sort(
    (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
  );

  for (const conv of sorted) {
    const bucket = getDateBucket(conv.lastMessageAt || conv.updatedAt, now);
    buckets.get(bucket)?.push(conv);
  }

  return DATE_BUCKET_ORDER.map((bucket) => ({
    bucket,
    items: buckets.get(bucket) || [],
  })).filter((g) => g.items.length > 0);
}

export function buildPdfFingerprint(file: File): string {
  return `pdf:${file.name}:${file.size}:${file.lastModified}`;
}

export function formatRelativeTime(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
