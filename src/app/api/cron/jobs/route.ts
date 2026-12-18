import { NextResponse } from "next/server";

// Vercel Cron entry point: drains the durable email queue and runs the
// anti-VPN maintenance jobs (feed refresh, retries, re-evaluation, cleanup).
// The DB-level lease inside runSecurityJobs prevents concurrent runs even if
// multiple cron invocations or the admin "run jobs" action overlap.
// Authenticate with the CRON_SECRET env var — Vercel sends it automatically.
export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { runSecurityJobs } = await import("@/lib/security/jobs");
  const { processEmailQueue, reportEmailQueueError } = await import("@/lib/mail");
  const emails = await processEmailQueue().catch(error => {
    reportEmailQueueError(error);
    return { sent: 0, retried: 0 };
  });
  const jobs = await runSecurityJobs().catch((error: unknown) => ({
    error: error instanceof Error ? error.name : "Error",
  }));
  return NextResponse.json({ emails, jobs }, { headers: { "Cache-Control": "no-store" } });
}
