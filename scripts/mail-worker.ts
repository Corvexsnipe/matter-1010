import { existsSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile();

// Run separately from slow security feed refreshes. --loop needs a persistent
// process supervisor; a once-per-minute cron cannot provide prompt delivery.
async function main() {
  const { db, configured } = await import("../src/lib/db");
  const { processEmailQueue, mailConfigured, reportEmailQueueError } = await import("../src/lib/mail");
  const { closeMailTransport } = await import("../src/lib/mail-transport");
  if (!configured() || !mailConfigured()) throw new Error("Mail worker requires database and SMTP configuration.");
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    do {
      const result = await processEmailQueue().catch(error => {
        reportEmailQueueError(error);
        if (!process.argv.includes("--loop")) throw error;
        return null;
      });
      if (result && (result.sent || result.retried || !process.argv.includes("--loop"))) console.log(JSON.stringify(result));
      if (!process.argv.includes("--loop") || controller.signal.aborted) break;
      await delay(1000, undefined, { signal: controller.signal }).catch(() => {});
    } while (!controller.signal.aborted);
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    await closeMailTransport();
    await db().$disconnect();
  }
}
main().catch(() => { console.error("Mail worker failed. Check configuration and connectivity."); process.exitCode = 1; });
