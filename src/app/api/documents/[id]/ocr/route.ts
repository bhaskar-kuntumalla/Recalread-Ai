import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { applyGuestSessionCookie, resolveDocumentOwner } from "@/lib/document-owner";
import { ServiceConfigError, getServiceSupabase } from "@/lib/supabase/service";
import { UUID_PATTERN, getOwnedDocument, jsonError } from "@/lib/pdf-documents";
import { DEFAULT_OCR_LANGUAGE, getOcrProgress, runOcrStep } from "@/lib/pdf-ocr-orchestrator";

export const runtime = "nodejs";
// One bounded step: a few short Sarvam calls plus at most one chunk download and submit.
export const maxDuration = 60;

type RouteContext = { params: Promise<{ id: string }> };
const LANGUAGE_PATTERN = /^[a-z]{2}-[A-Z]{2}$/;

function resolveLanguage(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return DEFAULT_OCR_LANGUAGE;
  if (typeof raw === "string" && LANGUAGE_PATTERN.test(raw)) return raw;
  return null;
}

async function ownedOrResponse(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) return { response: jsonError("Document not found.", 404) };
  const owner = resolveDocumentOwner(request);
  if (owner.issuedToken) return { response: jsonError("Document not found.", 404) };
  let service;
  try {
    service = getServiceSupabase();
  } catch (e) {
    if (e instanceof ServiceConfigError) {
      return { response: jsonError("Document storage is not configured on the server.", 503, "not_configured") };
    }
    throw e;
  }
  const doc = await getOwnedDocument(service, id, owner.ownerKey);
  if (!doc) return { response: jsonError("Document not found.", 404) };
  return { service, doc, owner };
}

/** Owner-checked OCR progress, for display and recovery after a refresh. */
export async function GET(request: NextRequest, context: RouteContext) {
  const limited = await enforceRateLimit(request, "light");
  if (limited) return limited;
  const ctx = await ownedOrResponse(request, context);
  if ("response" in ctx) return ctx.response;
  const progress = await getOcrProgress(ctx.service, ctx.doc.id);
  return NextResponse.json({ status: ctx.doc.status, progress }, { headers: { "Cache-Control": "no-store" } });
}

/** Runs one bounded OCR step. The browser calls this repeatedly until the state is "ready". */
export async function POST(request: NextRequest, context: RouteContext) {
  const limited = await enforceRateLimit(request, "ai");
  if (limited) return limited;
  const ctx = await ownedOrResponse(request, context);
  if ("response" in ctx) return ctx.response;

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) return jsonError("OCR is not configured on the server.", 500, "not_configured");

  let languageCode: string | null = DEFAULT_OCR_LANGUAGE;
  try {
    const body = (await request.json()) as { languageCode?: unknown };
    languageCode = resolveLanguage(body?.languageCode);
  } catch {
    languageCode = DEFAULT_OCR_LANGUAGE; // empty body is allowed
  }
  if (!languageCode) return jsonError("Unsupported OCR language.", 400);

  const { doc, service } = ctx;
  if (doc.status === "ready") {
    const progress = await getOcrProgress(service, doc.id);
    return NextResponse.json({ state: "ready", progress, message: null }, { headers: { "Cache-Control": "no-store" } });
  }
  if (doc.status === "failed") {
    const progress = await getOcrProgress(service, doc.id);
    return NextResponse.json(
      { state: "failed", progress, message: doc.last_error },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
  if (doc.status !== "ocr_pending" && doc.status !== "ocr_running") {
    return jsonError("This document is not ready for OCR yet.", 409, "not_ready");
  }

  try {
    const outcome = await runOcrStep(service, apiKey, doc, languageCode);
    const response = NextResponse.json(
      { state: outcome.state, progress: outcome.progress, message: outcome.message },
      { headers: { "Cache-Control": "no-store" } }
    );
    applyGuestSessionCookie(response, ctx.owner);
    return response;
  } catch {
    // Internal details are not returned. The next step resumes from the saved chunk states.
    return jsonError("OCR step could not complete. Please try again.", 500, "step_failed");
  }
}
