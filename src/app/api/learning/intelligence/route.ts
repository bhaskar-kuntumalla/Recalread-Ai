import { requireAuthenticatedUser } from "@/lib/document-owner";
import { NextRequest } from "next/server";
import { processLearningIntelligenceRequest } from "@/lib/learning-intelligence";

export const maxDuration = 45;

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;

  return processLearningIntelligenceRequest(request);
}
