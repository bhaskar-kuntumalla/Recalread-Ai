// Shared server-side rate limiter for expensive Sarvam-backed API routes.
//
// Storage:
// - Durable (recommended for production on Vercel): Upstash Redis over REST.
//   Enable by setting UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.
//   Uses one pipelined request per check: INCR, EXPIRE NX, TTL.
// - Fallback: in-memory fixed windows. This is per server instance only. On
//   serverless platforms, instances are not shared, so this is best-effort and
//   NOT production protection. A warning is logged once when it is in use in production.
//
// Identity:
// - Guests have no account, so clients are keyed by IP address.
// - The IP is hashed with a server-side salt before it is used as a storage key.
//   Raw IP addresses are never stored or logged.
// - Requests without a usable IP share one bucket with a stricter limit.
//
// Failure mode: if the durable store is unreachable, the check falls back to the
// in-memory counter so that a store outage does not block all users. This is logged.

import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export type RateLimitPolicyName = "ai" | "light" | "ocr" | "vision";

type Policy = { limit: number; windowSeconds: number };

// "ai": LLM and document Q&A. Expensive per request.
// "vision": image analysis calls (up to 6 per mixed message) isolated from document Q&A quota.
// "light": translation, TTS and speech-to-text. Cheaper but still billed.
// "ocr": internal chunk-polling steps for scanned PDFs so background OCR never drains user Q&A quota.
const POLICIES: Record<RateLimitPolicyName, Policy> = {
  ai: { limit: 20, windowSeconds: 600 },
  vision: { limit: 30, windowSeconds: 600 },
  light: { limit: 60, windowSeconds: 600 },
  ocr: { limit: 90, windowSeconds: 600 },
};

// Requests without a usable client IP share one bucket with a reduced limit.
const UNKNOWN_CLIENT_DIVISOR = 4;
const MEMORY_MAX_KEYS = 5000;
const STORE_TIMEOUT_MS = 2000;
const IP_PATTERN = /^[0-9a-fA-F:.]{3,45}$/;

type WindowState = { count: number; resetAt: number };
const memoryStore = new Map<string, WindowState>();
let warnedNoDurableStore = false;

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

export function isDurableRateLimitConfigured(): boolean {
  return getUpstashConfig() !== null;
}

function consumeMemory(key: string, windowSeconds: number): { count: number; ttlSeconds: number } {
  const now = Date.now();
  if (memoryStore.size > MEMORY_MAX_KEYS) {
    for (const [storedKey, state] of memoryStore) {
      if (state.resetAt <= now) memoryStore.delete(storedKey);
    }
  }
  const existing = memoryStore.get(key);
  if (!existing || existing.resetAt <= now) {
    const state = { count: 1, resetAt: now + windowSeconds * 1000 };
    memoryStore.set(key, state);
    return { count: 1, ttlSeconds: windowSeconds };
  }
  existing.count += 1;
  return {
    count: existing.count,
    ttlSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

async function consumeUpstash(
  key: string,
  windowSeconds: number
): Promise<{ count: number; ttlSeconds: number } | null> {
  const config = getUpstashConfig();
  if (!config) return null;

  try {
    const resp = await fetch(`${config.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", key],
        ["EXPIRE", key, windowSeconds, "NX"],
        ["TTL", key],
      ]),
      signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
    });
    if (!resp.ok) {
      console.error("Rate limit store returned HTTP", resp.status);
      return null;
    }
    const data = (await resp.json().catch(() => null)) as unknown;
    if (!Array.isArray(data) || data.length < 3) return null;
    const count = (data[0] as { result?: unknown })?.result;
    const ttl = (data[2] as { result?: unknown })?.result;
    if (typeof count !== "number" || typeof ttl !== "number") return null;

    // TTL -1 means the key has no expiry. That would lock the client out permanently, so
    // re-apply the window. This is best effort: if it fails, the next request repairs it.
    if (ttl === -1) {
      await fetch(`${config.url}/pipeline`, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
        body: JSON.stringify([["EXPIRE", key, windowSeconds]]),
        signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
      }).catch(() => undefined);
    }
    return { count, ttlSeconds: ttl > 0 ? ttl : windowSeconds };
  } catch (error) {
    console.error("Rate limit store unreachable:", error instanceof Error ? error.name : "UnknownError");
    return null;
  }
}

function getSalt(): string {
  // The salt only prevents trivial reversal of hashed IPs. It is never exposed.
  return process.env.RATE_LIMIT_SALT || process.env.SARVAM_API_KEY || "recallread-rate-limit";
}

function getClientIp(request: NextRequest): string | null {
  // Trust only x-real-ip. Vercel computes it from the connecting client, and Vercel overwrites
  // x-forwarded-for, which is client-controllable behind any other proxy. Do not fall back to
  // x-forwarded-for: if the app is ever placed behind another proxy, that header is spoofable.
  // Outside Vercel (for example local development) there is no IP, so the shared
  // "unidentified" bucket applies.
  const candidate = request.headers.get("x-real-ip")?.trim() ?? "";
  if (!candidate || candidate.length > 45 || !IP_PATTERN.test(candidate)) return null;
  return candidate;
}

function clientKey(request: NextRequest): { hashed: string | null } {
  const ip = getClientIp(request);
  if (!ip) return { hashed: null };
  const hashed = createHash("sha256").update(`${getSalt()}|${ip}`).digest("hex").slice(0, 32);
  return { hashed };
}

/**
 * Checks and records one request against the named policy.
 * Returns a 429 response when the limit is exceeded, otherwise null.
 */
export async function enforceRateLimit(
  request: NextRequest,
  policyName: RateLimitPolicyName
): Promise<NextResponse | null> {
  const policy = POLICIES[policyName];
  const { hashed } = clientKey(request);
  const known = hashed !== null;
  // In production, keep the strict UNKNOWN_CLIENT_DIVISOR for clients without x-real-ip.
  // In local development (where x-real-ip is absent), allow the full policy limit so
  // testing 6 images + follow-up mixed requests does not artificially 429 on request #8.
  const limit = known || !isProduction() ? policy.limit : Math.max(1, Math.floor(policy.limit / UNKNOWN_CLIENT_DIVISOR));
  const key = `rl:v1:${policyName}:${known ? hashed : "unidentified"}`;

  let state = await consumeUpstash(key, policy.windowSeconds);
  if (!state) {
    if (isDurableRateLimitConfigured()) {
      console.error("Rate limit durable store failed; using per-instance fallback for this request.");
    } else if (isProduction() && !warnedNoDurableStore) {
      warnedNoDurableStore = true;
      console.warn(
        "Rate limiting is per server instance only. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for production protection."
      );
    }
    state = consumeMemory(key, policy.windowSeconds);
  }

  if (state.count <= limit) return null;

  const retryAfter = Math.max(1, Math.ceil(state.ttlSeconds));
  return NextResponse.json(
    {
      error: "Too many requests. Please wait a few minutes before trying again.",
      retryAfterSeconds: retryAfter,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfter),
        "Cache-Control": "no-store",
      },
    }
  );
}
