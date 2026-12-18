import { NextResponse } from "next/server";
import { configured } from "@/lib/db";
import { mailConfigured, processEmailQueue, reportEmailQueueError } from "@/lib/mail";

export const runtime = "nodejs";
export const maxDuration = 300;

// Separate from security feed refreshes so slow maintenance cannot delay mail.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const headers = { "Cache-Control": "no-store" };
  if (!configured() || !mailConfigured()) {
    return NextResponse.json({ error: "Email delivery is not configured." }, { status: 503, headers });
  }
  try {
    const emails = await processEmailQueue({ budgetMs: 240_000, retryWindowMs: 10_000 });
    return NextResponse.json({ emails }, { status: emails.errors ? 503 : 200, headers });
  } catch (error) {
    reportEmailQueueError(error);
    return NextResponse.json({ error: "Email queue unavailable; retry this job." }, { status: 503, headers });
  }
}
