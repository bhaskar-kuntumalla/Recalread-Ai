import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/document-owner";

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;
  return NextResponse.json({ ok: true, claimedCount: 0, note: "Guest sessions are disabled." });
}
