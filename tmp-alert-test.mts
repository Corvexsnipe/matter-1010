import { existsSync } from "node:fs";
if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile();
const { sendMailResilient, SUPPORT_ALERT_EMAIL, processEmailQueue } = await import("./src/lib/mail");
const { db } = await import("./src/lib/db");
const { closeMailTransport } = await import("./src/lib/mail-transport");
await sendMailResilient({ email: SUPPORT_ALERT_EMAIL }, "ticket-alert", {
  ticket: "TEST-0001", subject: "Support alert delivery test", category: "GENERAL",
  business: "Test Business", name: "Devin Test", email: "devin@test.local",
  created: new Date().toISOString(), preview: "Automated delivery check — ignore this message.",
  url: "https://www.reviewmatters.org/review-matter-panel/support",
}, `ticket-alert:test-${Date.now()}`);
const result = await processEmailQueue();
console.log("queue:", JSON.stringify(result));
const row = await db().emailLog.findFirst({ orderBy: { createdAt: "desc" }, select: { status: true, attempts: true, detail: true, recipient: true } });
console.log("last row:", JSON.stringify(row));
await closeMailTransport();
await db().$disconnect();
