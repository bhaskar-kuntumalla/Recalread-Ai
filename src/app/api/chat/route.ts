import { requireAuthenticatedUser } from "@/lib/document-owner";

import { NextRequest, NextResponse } from "next/server";
import { resolveLanguagePreference } from "@/lib/language-intelligence";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const authCheck = await requireAuthenticatedUser(request);
  if (!authCheck.ok) return authCheck.response;

  const limited = await enforceRateLimit(request, "ai");
  if (limited) return limited;

  try {
    const apiKey = process.env.SARVAM_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Sarvam API key is not configured." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const message = body.message;
    const languageHint =
      typeof body.languageHint === "string"
        ? body.languageHint
        : typeof body.language === "string"
          ? body.language
          : "auto";
    const styleHint = typeof body.style === "string" ? body.style : undefined;

    if (typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { error: "Please provide a valid message." },
        { status: 400 }
      );
    }

    const resolvedLang = resolveLanguagePreference(languageHint, message.trim(), styleHint);

    const response = await fetch(
      "https://api.sarvam.ai/v2/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          model: "sarvam-105b",
          messages: [
            {
              role: "system",
              content: [
                "You are RecallRead AI, a helpful learning assistant.",
                resolvedLang.promptInstruction,
                "Do not claim that an answer comes from an uploaded document unless its content was provided.",
              ].join(" "),
            },
            {
              role: "user",
              content: message.trim(),
            },
          ],
          temperature: 0.6,
          max_tokens: 1200,
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Sarvam API error:", response.status, errorText);

      return NextResponse.json(
        { error: "Sarvam AI request failed. Please check your API access." },
        { status: response.status }
      );
    }

    const data = await response.json();
    const answer = data.choices?.[0]?.message?.content;

    if (!answer) {
      return NextResponse.json(
        { error: "No answer received from Sarvam AI." },
        { status: 502 }
      );
    }

    return NextResponse.json({ answer });
  } catch (error) {
    console.error("Chat API error:", error);

    return NextResponse.json(
      { error: "Something went wrong while processing your request." },
      { status: 500 }
    );
  }
}
