import { existsSync } from "node:fs";
if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile();

// One-off backfill for accounts created before IP tracking shipped. Fills
// User.registrationIp from the earliest observed network: login history first,
// then the encrypted IP stored on the user's earliest review. Hashes are
// regenerated so shared-network detection picks these accounts up too.
//   npx tsx scripts/backfill-registration-ip.ts
async function main() {
  const { db } = await import("../src/lib/db");
  const { decryptIp, ipHashCurrent } = await import("../src/lib/security/ip-resolver");
  const users = await db().user.findMany({ where: { registrationIp: null }, select: { id: true, email: true } });
  let filled = 0;
  for (const user of users) {
    const login = await db().loginHistory.findFirst({ where: { userId: user.id, ipAddress: { not: null } }, orderBy: { createdAt: "asc" }, select: { ipAddress: true } });
    let ip = login?.ipAddress ?? null;
    if (!ip) {
      const review = await db().review.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "asc" }, include: { securityAssessment: { select: { encryptedIp: true } } } });
      ip = decryptIp(review?.securityAssessment?.encryptedIp);
    }
    if (!ip) continue;
    const hashed = ipHashCurrent(ip);
    await db().user.update({ where: { id: user.id }, data: { registrationIp: ip, registrationIpHash: hashed.hash, registrationIpHashVersion: hashed.version } });
    console.log(`${user.email} <- ${ip}`);
    filled++;
  }
  console.log(`backfilled ${filled} of ${users.length} account(s)`);
  await db().$disconnect();
}
main().catch(error => { console.error("backfill failed:", error instanceof Error ? error.message : "unknown"); process.exitCode = 1; });
