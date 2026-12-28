import { NextRequest } from "next/server";
import { processLearningIntelligenceRequest } from "@/lib/learning-intelligence";

export const maxDuration = 45;

export async function POST(request: NextRequest) {
  return processLearningIntelligenceRequest(request);
}
