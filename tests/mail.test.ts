import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import nodemailer from "nodemailer";
import { Prisma, type PrismaClient, type EmailLog } from "@prisma/client";
import { db } from "../src/lib/db";
import { sendMail, sendMailResilient, processEmailQueue, wakeEmailQueue } from "../src/lib/mail";
import { closeMailTransport } from "../src/lib/mail-transport";
import { emailExpired, emailRetryDelay, mailFailure } from "../src/lib/mail-policy";
import { GET as emailCron } from "../src/app/api/cron/email/route";

// An in-memory queue and mocked SMTP keep these tests isolated from the real
// database and provider. Exercise public send/drain functions, not real emails.
const rows: EmailLog[] = [];
let sends: nodemailer.SendMailOptions[] = [];
let transports = 0;
let active = 0, maxActive = 0;
let deliver: () => Promise<{ accepted: string[] }>;
const environment = { ...process.env };
const databaseGlobal = globalThis as unknown as { prisma?: PrismaClient };
const originalDatabase = databaseGlobal.prisma;
let sequence = 0;

function row(overrides: Partial<EmailLog> = {}): EmailLog {
  return {
    id: `mail-${++sequence}`, userId: null, recipient: "recipient@example.invalid",
    kind: "review-received", status: "queued", detail: "", dedupeKey: null,
    subject: "Review received", body: "Your review was received.", attempts: 0,
    nextRetryAt: new Date(), createdAt: new Date(), updatedAt: new Date(), ...overrides,
  };
}

function matches(item: EmailLog, where: Prisma.EmailLogWhereInput = {}) {
  if (typeof where.id === "string" && item.id !== where.id) return false;
  if (typeof where.status === "string" && item.status !== where.status) return false;
  if (typeof where.attempts === "number" && item.attempts !== where.attempts) return false;
  if (where.nextRetryAt && typeof where.nextRetryAt === "object" && "lte" in where.nextRetryAt) {
    const bound = where.nextRetryAt.lte;
    assert.ok(bound instanceof Date || typeof bound === "string");
    if (!item.nextRetryAt || item.nextRetryAt > new Date(bound)) return false;
  }
  if (where.updatedAt && typeof where.updatedAt === "object" && "lt" in where.updatedAt) {
    const bound = where.updatedAt.lt;
    assert.ok(bound instanceof Date || typeof bound === "string");
    if (item.updatedAt >= new Date(bound)) return false;
  }
  return true;
}

beforeEach(() => {
  // No real Prisma operation can be made by the functions exercised below.
  process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";
  process.env.SMTP_HOST = "smtp.example.invalid";
  process.env.SMTP_USER = "test";
  process.env.SMTP_PASSWORD = "test";
  process.env.MAIL_FROM = "sender@example.invalid";
  process.env.APP_URL = "https://review.example.invalid";
  rows.length = 0;
  sends = [];
  transports = 0; active = 0; maxActive = 0;
  deliver = async () => ({ accepted: ["recipient@example.invalid"] });
  const unexpected = () => { throw new Error("Unexpected database operation in isolated mail test."); };
  databaseGlobal.prisma = {
    emailTemplate: { findUnique: unexpected },
    accountToken: { findUnique: unexpected },
    emailLog: { create: unexpected, findMany: unexpected, updateMany: unexpected },
  } as unknown as PrismaClient;
  const prisma = db();
  mock.method(dns.promises, "lookup", async () => ({ address: "127.0.0.1", family: 4 }));
  mock.method(nodemailer, "createTransport", (options: { pool: boolean; maxRequeues: number; requireTLS: boolean }) => {
    transports++;
    assert.equal(options.pool, true);
    assert.equal(options.maxRequeues, 0);
    return {
      close() {},
      async sendMail(message: nodemailer.SendMailOptions) {
        sends.push(message);
        active++; maxActive = Math.max(maxActive, active);
        try { return await deliver(); } finally { active--; }
      },
    };
  });
  mock.method(prisma.emailTemplate, "findUnique", async () => null);
  mock.method(prisma.accountToken, "findUnique", async () => null);
  mock.method(prisma.emailLog, "create", async ({ data }: { data: Prisma.EmailLogUncheckedCreateInput }) => {
    if (data.dedupeKey && rows.some(item => item.dedupeKey === data.dedupeKey)) {
      throw new Prisma.PrismaClientKnownRequestError("Duplicate", { code: "P2002", clientVersion: "test" });
    }
    const item = row({
      recipient: data.recipient, kind: data.kind, status: data.status,
      subject: data.subject, body: data.body, dedupeKey: data.dedupeKey,
    });
    rows.push(item);
    return { ...item };
  });
  mock.method(prisma.emailLog, "findMany", async ({ where, take }: Prisma.EmailLogFindManyArgs) =>
    rows.filter(item => matches(item, where)).sort((a, b) => (a.nextRetryAt?.getTime() ?? 0) - (b.nextRetryAt?.getTime() ?? 0))
      .slice(0, take ?? 25).map(item => ({ ...item })));
  mock.method(prisma.emailLog, "updateMany", async ({ where, data }: Prisma.EmailLogUpdateManyArgs) => {
    const matched = rows.filter(item => matches(item, where));
    for (const item of matched) {
      if (typeof data.status === "string") item.status = data.status;
      if (typeof data.detail === "string") item.detail = data.detail;
      if (data.nextRetryAt === null || data.nextRetryAt instanceof Date) item.nextRetryAt = data.nextRetryAt;
      if (typeof data.attempts === "object" && data.attempts.increment) item.attempts += data.attempts.increment;
      item.updatedAt = new Date();
    }
    return { count: matched.length };
  });
});

afterEach(async () => {
  await globalThis.__emailQueueRun;
  await closeMailTransport();
  mock.restoreAll();
  databaseGlobal.prisma = originalDatabase;
  for (const key of ["DATABASE_URL", "SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM", "APP_URL", "CRON_SECRET"]) {
    if (environment[key] === undefined) delete process.env[key];
    else process.env[key] = environment[key];
  }
});

describe("email delivery queue", () => {
  it("sends brand-new rows without a one-minute grace period and reuses the SMTP transport", async () => {
    await sendMail({ email: "recipient@example.invalid" }, "review-received", { name: "Customer" });
    await sendMail({ email: "recipient@example.invalid" }, "claim-received", { name: "Customer" });
    assert.equal(transports, 1);
    assert.equal(sends.length, 2);
    assert.ok(rows.every(item => item.status === "sent" && item.attempts === 1 && item.nextRetryAt === null));
    assert.match(String(sends[0].messageId), /^<mail-\d+@review\.example\.invalid>$/);
  });

  it("awaits persistence but lets the response finish while SMTP is slow", async () => {
    let release!: (value: { accepted: string[] }) => void;
    deliver = () => new Promise(resolve => { release = resolve; });
    await sendMailResilient({ email: "recipient@example.invalid" }, "review-received", {});
    assert.equal(rows.length, 1);
    // Wait for SMTP to start, without completing its promise.
    while (!release) await new Promise(resolve => setImmediate(resolve));
    assert.equal(rows[0].status, "sending");
    release({ accepted: ["recipient@example.invalid"] });
    await processEmailQueue();
    assert.equal(rows[0].status, "sent");
  });

  it("schedules a temporary failure promptly, respects its due time, then succeeds", async () => {
    deliver = async () => { throw Object.assign(new Error("private SMTP response"), { code: "ETIMEDOUT" }); };
    rows.push(row());
    const before = Date.now();
    await processEmailQueue();
    assert.equal(rows[0].status, "queued");
    assert.ok(rows[0].nextRetryAt!.getTime() >= before + 2000);
    assert.ok(rows[0].nextRetryAt!.getTime() < Date.now() + 3000);
    assert.doesNotMatch(rows[0].detail, /private SMTP response/);
    await processEmailQueue();
    assert.equal(sends.length, 1);
    rows[0].nextRetryAt = new Date(0);
    deliver = async () => ({ accepted: ["recipient@example.invalid"] });
    await processEmailQueue();
    assert.equal(rows[0].status, "sent");
    assert.equal(rows[0].attempts, 2);
    assert.equal(sends[0].messageId, sends[1].messageId);
  });

  it("recovers transport setup failures instead of leaving a sending row stuck", async () => {
    mock.method(dns.promises, "lookup", async () => { throw Object.assign(new Error("DNS failed"), { code: "EAI_AGAIN" }); });
    rows.push(row());
    await processEmailQueue();
    assert.equal(rows[0].status, "queued");
    assert.equal(rows[0].attempts, 1);
    assert.match(rows[0].detail, /hostname could not be resolved/);
    assert.equal(transports, 0);
    assert.equal(globalThis.__mailTransport, undefined);
  });

  it("opens a fresh transport after a connection failure", async () => {
    rows.push(row());
    deliver = async () => { throw Object.assign(new Error("Socket closed"), { code: "ESOCKET" }); };
    await processEmailQueue();
    assert.equal(transports, 1);
    assert.equal(globalThis.__mailTransport, undefined);
    rows[0].nextRetryAt = new Date(0);
    deliver = async () => ({ accepted: ["recipient@example.invalid"] });
    await processEmailQueue();
    assert.equal(transports, 2);
    assert.equal(rows[0].status, "sent");
  });

  it("retries short failures within the serverless wake window", async () => {
    rows.push(row());
    deliver = async () => {
      if (sends.length === 1) throw Object.assign(new Error("Socket closed"), { code: "ESOCKET" });
      return { accepted: ["recipient@example.invalid"] };
    };
    await processEmailQueue({ retryWindowMs: 5000 });
    assert.equal(rows[0].status, "sent");
    assert.equal(rows[0].attempts, 2);
    assert.equal(transports, 2);
  });

  it("leaves long backoffs queued instead of waiting beyond the serverless retry window", async () => {
    rows.push(row());
    deliver = async () => { throw Object.assign(new Error("Authentication rejected"), { code: "EAUTH" }); };
    await processEmailQueue({ retryWindowMs: 1000 });
    assert.equal(rows[0].status, "queued");
    assert.equal(rows[0].attempts, 1);
    assert.ok(rows[0].nextRetryAt!.getTime() > Date.now() + 50_000);
  });

  it("persists notifications while SMTP configuration is missing", async () => {
    delete process.env.SMTP_HOST;
    await sendMailResilient({ email: "recipient@example.invalid" }, "review-received", {});
    await processEmailQueue();
    assert.equal(rows[0].status, "queued");
    assert.equal(sends.length, 0);
    process.env.SMTP_HOST = "smtp.example.invalid";
    await processEmailQueue();
    assert.equal(rows[0].status, "sent");
  });

  it("marks permanent SMTP rejections failed and does not retry them automatically", async () => {
    deliver = async () => { throw Object.assign(new Error("Rejected recipient"), { code: "EENVELOPE", responseCode: 550 }); };
    rows.push(row());
    await processEmailQueue();
    await processEmailQueue();
    assert.equal(rows[0].status, "failed");
    assert.equal(rows[0].nextRetryAt, null);
    assert.equal(sends.length, 1);
  });

  it("does not report provider acceptance if SMTP accepts no recipients", async () => {
    deliver = async () => ({ accepted: [] });
    rows.push(row());
    await processEmailQueue();
    assert.equal(rows[0].status, "failed");
  });

  it("keeps authentication failures queued with a longer delay and safe details", async () => {
    deliver = async () => { throw Object.assign(new Error("secret-credential@example.invalid"), { code: "EAUTH", responseCode: 535 }); };
    rows.push(row());
    const before = Date.now();
    await processEmailQueue();
    assert.equal(rows[0].status, "queued");
    assert.ok(rows[0].nextRetryAt!.getTime() >= before + 60_000);
    assert.doesNotMatch(rows[0].detail, /secret-credential/);
    assert.match(rows[0].detail, /authentication failed/);
  });

  it("automatically recovers full mailboxes and sender configuration failures", async () => {
    for (const failure of [
      { code: "EENVELOPE", command: "RCPT TO", responseCode: 552, response: "552 5.2.2 recipient-private mailbox full" },
      { code: "EENVELOPE", command: "MAIL FROM", responseCode: 550 },
    ]) {
      const item = row();
      rows.push(item);
      deliver = async () => { throw Object.assign(new Error("private-provider-response"), failure); };
      await processEmailQueue();
      assert.equal(item.status, "queued");
      assert.ok(item.nextRetryAt!.getTime() > Date.now() + 50_000);
      assert.doesNotMatch(item.detail, /private/);
      item.nextRetryAt = new Date(0);
      deliver = async () => ({ accepted: ["recipient@example.invalid"] });
      await processEmailQueue();
      assert.equal(item.status, "sent");
    }
    assert.equal(mailFailure({ responseCode: 552, response: "552 5.3.4 Message too large", command: "DATA" }).permanent, true);
    assert.equal(mailFailure({ responseCode: 550, response: "550 5.1.1 No such user", command: "RCPT TO" }).permanent, true);
  });

  it("recovers abandoned claims without stealing fresh claims", async () => {
    rows.push(row({ status: "sending", attempts: 1, updatedAt: new Date(Date.now() - 360_000) }), row({ status: "sending", attempts: 1 }));
    await processEmailQueue();
    assert.equal(rows[0].status, "sent");
    assert.equal(rows[0].attempts, 2);
    assert.equal(rows[1].status, "sending");
    assert.equal(sends.length, 1);
  });

  it("bounds parallel sends and prevents overlapping local drain runs", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    deliver = async () => { await gate; return { accepted: ["recipient@example.invalid"] }; };
    rows.push(...Array.from({ length: 8 }, () => row()));
    const first = processEmailQueue();
    assert.equal(processEmailQueue(), first);
    while (active < 3) await new Promise(resolve => setImmediate(resolve));
    assert.equal(maxActive, 3);
    release();
    await first;
    assert.equal(sends.length, 8);
    assert.equal(maxActive, 3);
    assert.ok(rows.every(item => item.status === "sent" && item.attempts === 1));
  });

  it("drains multiple batches and picks up mail queued during delivery", async () => {
    rows.push(...Array.from({ length: 60 }, () => row()));
    let added = false;
    deliver = async () => {
      if (!added) { added = true; rows.push(row()); }
      return { accepted: ["recipient@example.invalid"] };
    };
    const result = await processEmailQueue();
    assert.equal(result.sent, 61);
    assert.equal(sends.length, 61);
    assert.ok(rows.every(item => item.status === "sent" && item.attempts === 1));
    assert.ok(maxActive <= 3);
  });

  it("does not lose a wakeup after an active worker selected its final empty batch", async () => {
    const original = db().emailLog.findMany.bind(db().emailLog);
    let release!: () => void;
    let selected!: () => void;
    const snapshotTaken = new Promise<void>(resolve => { selected = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    let first = true;
    mock.method(db().emailLog, "findMany", async (args: Prisma.EmailLogFindManyArgs) => {
      if (first) {
        first = false;
        selected();
        await gate;
        return []; // Snapshot taken before the new row existed.
      }
      return original(args);
    });
    const activeRun = processEmailQueue();
    await snapshotTaken;
    rows.push(row());
    wakeEmailQueue();
    release();
    await activeRun;
    // Let the wakeup's continuation start the follow-up run.
    await new Promise(resolve => setImmediate(resolve));
    await globalThis.__emailQueueRun;
    assert.equal(rows[0].status, "sent");
    assert.equal(sends.length, 1);
  });

  it("stops claiming work before the execution budget is exhausted", async () => {
    rows.push(...Array.from({ length: 8 }, () => row()));
    let now = Date.now();
    mock.method(Date, "now", () => now);
    deliver = async () => {
      now += 60_000;
      return { accepted: ["recipient@example.invalid"] };
    };
    await processEmailQueue({ budgetMs: 100_000 });
    assert.ok(sends.length > 0 && sends.length < 8);
    assert.ok(rows.some(item => item.status === "queued" && item.attempts === 0));
    assert.ok(rows.every(item => item.status !== "sending"));
  });

  it("deduplicates concurrent notifications for the same event", async () => {
    await Promise.all([
      sendMailResilient({ email: "recipient@example.invalid" }, "review-received", {}, "event:1"),
      sendMailResilient({ email: "recipient@example.invalid" }, "review-received", {}, "event:1"),
    ]);
    await processEmailQueue();
    assert.equal(rows.length, 1);
    assert.equal(sends.length, 1);
  });

  it("expires old mail and suppresses account links already used or removed", async () => {
    rows.push(
      row({ kind: "reset", createdAt: new Date(Date.now() - 3600_000) }),
      row({ createdAt: new Date(Date.now() - 7 * 86400_000) }),
      row({ kind: "verify", body: `Verify: https://review.example.invalid/verify-email?token=${"a".repeat(64)}` }),
    );
    await processEmailQueue();
    assert.equal(sends.length, 0);
    assert.ok(rows.every(item => item.status === "failed"));
  });

  it("retains ordinary notifications through a multi-day outage without extending account links", async () => {
    const now = Date.now();
    const createdAt = new Date(now - 2 * 86400_000);
    assert.equal(emailExpired({ kind: "ticket-alert", createdAt }, now), false);
    assert.equal(emailExpired({ kind: "verify", createdAt }, now), true);
    assert.equal(emailExpired({ kind: "reset", createdAt }, now), true);
    rows.push(row({ kind: "ticket-alert", createdAt }));
    await processEmailQueue();
    assert.equal(rows[0].status, "sent");
  });

  it("does not acknowledge or requeue an attempt whose ownership changed", async () => {
    rows.push(row());
    deliver = async () => {
      rows[0].attempts++; // Another process reclaimed the stale attempt.
      rows[0].detail = "Newer attempt";
      return { accepted: ["recipient@example.invalid"] };
    };
    const result = await processEmailQueue();
    assert.equal(rows[0].status, "sending");
    assert.equal(rows[0].detail, "Newer attempt");
    assert.equal(result.sent, 0);
  });

  it("keeps an ambiguous accepted send leased if the DB acknowledgement fails", async () => {
    rows.push(row());
    const original = db().emailLog.updateMany.bind(db().emailLog);
    mock.method(db().emailLog, "updateMany", async (args: Prisma.EmailLogUpdateManyArgs) => {
      if (args.data.status === "sent") throw new Error("DB unavailable");
      return original(args);
    });
    mock.method(console, "error", () => {});
    await processEmailQueue();
    assert.equal(rows[0].status, "sending");
    await processEmailQueue();
    assert.equal(sends.length, 1);
  });

  it("surfaces persistence failures to the caller rather than pretending mail was queued", async () => {
    mock.method(db().emailLog, "create", async () => { throw new Error("DB unavailable"); });
    await assert.rejects(sendMailResilient({ email: "recipient@example.invalid" }, "verify", {}), /DB unavailable/);
    assert.equal(sends.length, 0);
  });

  it("protects the email cron and reports configuration and database failures", async () => {
    process.env.CRON_SECRET = "mail-test-secret";
    const request = () => new Request("https://review.example.invalid/api/cron/email", {
      headers: { authorization: "Bearer mail-test-secret" },
    });
    const unauthorized = await emailCron(new Request("https://review.example.invalid/api/cron/email"));
    assert.equal(unauthorized.status, 401);
    delete process.env.SMTP_HOST;
    assert.equal((await emailCron(request())).status, 503);
    process.env.SMTP_HOST = "smtp.example.invalid";
    rows.push(row());
    assert.equal((await emailCron(request())).status, 200);
    assert.equal(rows[0].status, "sent");
    mock.method(console, "error", () => {});
    mock.method(db().emailLog, "findMany", async () => { throw new Error("private DB error"); });
    const failed = await emailCron(request());
    assert.equal(failed.status, 503);
    assert.doesNotMatch(await failed.text(), /private/);
  });

  it("caps retry delays and redacts unknown provider exceptions", () => {
    assert.equal(emailRetryDelay(1), 2000);
    assert.equal(emailRetryDelay(500), 600_000);
    assert.doesNotMatch(mailFailure(new Error("password=private")).detail, /private/);
  });
});
