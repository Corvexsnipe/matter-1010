import { PrismaClient } from "@prisma/client";
import { existsSync } from "node:fs";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile();
const prisma = new PrismaClient();
async function main() {
  const counts = await prisma.emailLog.groupBy({ by: ["status"], _count: true });
  console.log("Email status counts:", JSON.stringify(counts));
  const rows = await prisma.emailLog.findMany({
    where: { status: { not: "sent" } }, orderBy: { createdAt: "desc" }, take: 30,
    select: { kind: true, status: true, detail: true, attempts: true, createdAt: true, nextRetryAt: true },
  });
  for (const { detail, ...row } of rows) {
    // Diagnose without printing recipient addresses, message bodies, or credentials.
    const cause = /auth|535|credentials/i.test(detail) ? "SMTP authentication"
      : /timeout|ETIME/i.test(detail) ? "SMTP/DNS timeout"
      : /ENOTFOUND|EAI_AGAIN/i.test(detail) ? "DNS lookup"
      : /ECONN|socket|connection/i.test(detail) ? "SMTP connection"
      : /550|551|552|553|554|reject|blocked|sender|recipient/i.test(detail) ? "SMTP rejection"
      : detail ? "Other failure" : "No failure recorded";
    const codes = detail.match(/\b(?:E[A-Z_]{3,}|[245]\d\d)\b/g);
    console.log(JSON.stringify({ ...row, cause, codes }));
  }
  console.log("SMTP config:", {
    host: process.env.SMTP_HOST, port: process.env.SMTP_PORT,
    secure: process.env.SMTP_SECURE, credentialsPresent: Boolean(process.env.SMTP_USER && process.env.SMTP_PASSWORD),
  });
}
main().catch(() => { console.error("Database diagnostic failed."); process.exitCode = 1; }).finally(() => prisma.$disconnect());
