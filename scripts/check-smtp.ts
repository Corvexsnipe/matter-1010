import { existsSync } from "node:fs";
import { getMailTransport, closeMailTransport } from "../src/lib/mail-transport";
import { mailFailure } from "../src/lib/mail-policy";

if (!process.env.SMTP_HOST && existsSync(".env")) process.loadEnvFile();

// Verifies SMTP credentials only — sends no email.
async function main() {
  if (!process.env.SMTP_HOST) throw new Error("SMTP not configured");
  const started = Date.now();
  try {
    const transport = await getMailTransport();
    await transport.verify();
    console.log(`SMTP authentication succeeded in ${Date.now() - started}ms. No email was sent; sender acceptance and inbox arrival were not tested.`);
  } finally { await closeMailTransport(); }
}
main().catch(error => { console.error("SMTP check failed:", mailFailure(error).detail); process.exitCode = 1; });
