import { Prisma } from "@prisma/client";
import { AppError, appUrl, configured, db } from "./db";
import { digest, token } from "./security";
import { after } from "next/server";
import { setTimeout as delay } from "node:timers/promises";
import { getMailTransport, mailConfigured, resetMailTransport, MAIL_CONCURRENCY } from "./mail-transport";
import { emailExpired, emailRetryDelay, mailFailure } from "./mail-policy";
export { mailConfigured } from "./mail-transport";

// Operations inbox for new tickets and unassigned owner replies.
export const SUPPORT_ALERT_EMAIL = process.env.SUPPORT_ALERT_EMAIL || "zaidirehan904@gmail.com";

// Minimal branded HTML wrapper; the plain-text body remains the fallback.
function toHtml(text: string) {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const linked = escaped.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#6935d8">$1</a>');
  return `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f7f5fb;font-family:Arial,Helvetica,sans-serif;color:#221633"><div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e9e4f2;border-radius:12px;padding:28px"><div style="font-size:17px;font-weight:700;color:#49278f;margin-bottom:18px">review<span style="font-weight:400">matters</span></div><div style="font-size:13px;line-height:1.7;white-space:pre-wrap">${linked}</div><p style="font-size:10.5px;color:#9a8cae;margin-top:26px;border-top:1px solid #eee8f6;padding-top:14px">Review Matters · Real reviews. Clearer decisions.</p></div></body></html>`;
}

export const DEFAULT_TEMPLATES: Record<string, { subject: string; body: string; description: string }> = {
  verify: {
    subject: "Verify your Review Matters email",
    body: "Hello {{name}},\n\nVerify your email using this link:\n\n{{url}}\n\nIf you did not request this, ignore this email. Never share this link.",
    description: "Sent when someone registers or requests a new verification link. Placeholders: {{name}}, {{url}}",
  },
  reset: {
    subject: "Reset your Review Matters password",
    body: "Hello {{name}},\n\nReset your password using this link:\n\n{{url}}\n\nIf you did not request this, ignore this email. Never share this link.",
    description: "Sent for password reset requests. Placeholders: {{name}}, {{url}}",
  },
  "review-received": {
    subject: "Your review for {{business}} was submitted – Review Matters",
    body: "Hi {{name}},\n\nThank you for sharing your experience on Review Matters.\n\nYour review for {{business}} has been submitted successfully. It will go live publicly once our staff team verifies and approves it — every review is checked before publication to keep the platform trustworthy.\n\nYou can follow its status in your account:\n{{url}}\n\nThank you,\nTeam Review Matters",
    description: "Sent to the reviewer right after a review is submitted; it goes live only after staff approval. Placeholders: {{name}}, {{business}}, {{url}}",
  },
  "review-confirmation": {
    subject: "Your review for {{business}} was approved – Review Matters",
    body: "Hi {{name}},\n\nGood news — our moderation team approved your review for {{business}} and it is now live on the platform.\n\nThank you for helping others make better decisions.\n\n{{url}}\n\nThank you,\nTeam Review Matters",
    description: "Sent when a moderator approves and publishes a review. Placeholders: {{name}}, {{business}}, {{url}}",
  },
  "ticket-confirmation": {
    subject: "Support ticket {{ticket}} received – Review Matters",
    body: "Hi {{name}},\n\nYour support ticket {{ticket}} has been created.\n\nSubject: {{subject}}\nCategory: {{category}}\n\nOur team will review it and reply by email and in your dashboard. You can follow the conversation here:\n\n{{url}}\n\nThank you,\nTeam Review Matters",
    description: "Confirmation sent to the ticket creator. Placeholders: {{name}}, {{ticket}}, {{subject}}, {{category}}, {{url}}",
  },
  "ticket-alert": {
    subject: "New support ticket {{ticket}}: {{subject}}",
    body: "A new support ticket was created.\n\nTicket: {{ticket}}\nSubject: {{subject}}\nCategory: {{category}}\nBusiness: {{business}}\nFrom: {{name}} <{{email}}>\nSubmitted: {{created}}\n\nMessage preview:\n{{preview}}\n\nOpen the ticket: {{url}}",
    description: "Staff alert for new tickets and unassigned owner replies. Placeholders: {{ticket}}, {{subject}}, {{category}}, {{business}}, {{name}}, {{email}}, {{created}}, {{preview}}, {{url}}",
  },
  "ticket-reply-owner": {
    subject: "New reply on ticket {{ticket}} – Review Matters",
    body: "Hi {{name}},\n\nOur support team replied to your ticket {{ticket}} ({{subject}}).\n\nReply preview:\n{{preview}}\n\nView the conversation and respond: {{url}}\n\nThank you,\nTeam Review Matters",
    description: "Sent to the business owner when staff reply. Placeholders: {{name}}, {{ticket}}, {{subject}}, {{preview}}, {{url}}",
  },
  "ticket-reply-staff": {
    subject: "Owner replied on ticket {{ticket}}: {{subject}}",
    body: "The business owner replied to a ticket.\n\nTicket: {{ticket}}\nSubject: {{subject}}\nBusiness: {{business}}\nFrom: {{name}} <{{email}}>\n\nReply preview:\n{{preview}}\n\nOpen the ticket: {{url}}",
    description: "Sent to the assigned staff member (or the support inbox) when an owner replies. Placeholders: {{ticket}}, {{subject}}, {{business}}, {{name}}, {{email}}, {{preview}}, {{url}}",
  },
  "ticket-status": {
    subject: "Ticket {{ticket}} is now {{status}} – Review Matters",
    body: "Hi {{name}},\n\nThe status of your support ticket {{ticket}} ({{subject}}) changed to {{status}}.\n\n{{detail}}\n\nView the ticket: {{url}}\n\nThank you,\nTeam Review Matters",
    description: "Sent to the owner when a ticket status changes. Placeholders: {{name}}, {{ticket}}, {{subject}}, {{status}}, {{detail}}, {{url}}",
  },
  "claim-received": {
    subject: "Your business claim for {{business}} was submitted – Review Matters",
    body: "Hi {{name}},\n\nThank you — we received your ownership claim for {{business}}.\n\nOur verification team reviews every claim manually. Once it is approved you can manage the business profile, reply to reviews, and print your QR poster.\n\nYou can follow its status in your dashboard:\n{{url}}\n\nThank you,\nTeam Review Matters",
    description: "Sent to the claimant right after a business claim/registration is submitted. Placeholders: {{name}}, {{business}}, {{url}}",
  },
  "claim-approval": {
    subject: "Your ownership of {{business}} was approved – Review Matters",
    body: "Hi {{name}},\n\nGood news — your ownership claim for {{business}} has been verified and approved.\n\nYou can now manage the business profile, reply to reviews, print your QR poster, and handle support tickets from your dashboard:\n\n{{url}}\n\nThank you,\nTeam Review Matters",
    description: "Sent to the claimant when an administrator approves a business ownership claim. Placeholders: {{name}}, {{business}}, {{url}}",
  },
  "review-decision": {
    subject: "Your review for {{business}} was {{status}} – Review Matters",
    body: "Hi {{name}},\n\nYour review for {{business}} was {{status}} by our moderation team.\n\n{{reason}}\n\nYou can view the status and appeal the decision from your account:\n{{url}}\n\nThank you,\nTeam Review Matters",
    description: "Sent when a moderator rejects, hides, or removes a review. Placeholders: {{name}}, {{business}}, {{status}}, {{reason}}, {{url}}",
  },
  "claim-decision": {
    subject: "Your ownership claim for {{business}} was {{status}} – Review Matters",
    body: "Hi {{name}},\n\nYour ownership claim for {{business}} was {{status}} by our verification team.\n\n{{reason}}\n\nView your dashboard for details:\n{{url}}\n\nThank you,\nTeam Review Matters",
    description: "Sent to the claimant when an administrator rejects a business ownership claim. Placeholders: {{name}}, {{business}}, {{status}}, {{reason}}, {{url}}",
  },
  "claim-decision-staff": {
    subject: "Claim {{status}}: {{business}} – Review Matters",
    body: "A business ownership claim was decided.\n\nBusiness: {{business}}\nClaimant: {{name}} <{{email}}>\nDecision: {{status}}\nReason: {{reason}}\n\nOpen the claims queue: {{url}}",
    description: "Sent to the operations inbox when a business claim is approved or rejected. Placeholders: {{business}}, {{name}}, {{email}}, {{status}}, {{reason}}, {{url}}",
  },
  "domain-proof": {
    subject: "Action needed: verify your domain for {{business}} – Review Matters",
    body: "Hi {{name}},\n\nTo continue your ownership verification for {{business}}, please prove control of {{website}}.\n\nAdd the following line where it is publicly visible on the website — for example in a page footer or a page linked from the homepage:\n\nreviewmatters-verification: {{code}}\n\nAlternatively, reply to this email from an email address on the business domain.\n\nOnce it is in place, let us know and an administrator will complete the check.\n\nThank you,\nTeam Review Matters",
    description: "Sent when an admin requests domain proof for a claim or ownership report. Placeholders: {{name}}, {{business}}, {{website}}, {{code}}",
  },
};

async function render(kind: string, vars: Record<string, string>) {
  const stored = await db().emailTemplate.findUnique({ where: { key: kind } }).catch(() => null);
  const template = stored || DEFAULT_TEMPLATES[kind];
  if (!template) throw new AppError("This email type is not configured.", 503);
  const fill = (text: string) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? "");
  return { subject: fill(template.subject), body: fill(template.body) };
}

// Persist before returning to the caller. "sent" means SMTP accepted the mail,
// not that the recipient's server delivered it to the inbox.
type LogRow = { id: string; recipient: string; kind: string; subject: string; body: string; attempts: number; createdAt: Date };
const deliveryFields = { id: true, recipient: true, kind: true, subject: true, body: true, attempts: true, createdAt: true } as const;

export function reportEmailQueueError(error: unknown) {
  console.error("email_queue_failed", { type: error instanceof Error ? error.name : "UnknownError" });
}

// Renders the template and reserves the send. A dedupe key conflict means the
// same logical email is already queued or sent, so it is never duplicated.
async function enqueue(user: { id?: string; email: string }, kind: string, vars: Record<string, string>, dedupeKey?: string): Promise<LogRow | null> {
  const { subject, body } = await render(kind, vars);
  try {
    return await db().emailLog.create({
      data: { userId: user.id || null, recipient: user.email, kind, status: "queued", subject, body, nextRetryAt: new Date(), dedupeKey: dedupeKey || null },
      select: deliveryFields,
    });
  } catch (error) {
    if (dedupeKey && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
    throw error;
  }
}

// One delivery attempt against a queued row. The status flip to "sending" is
// an atomic claim so concurrent senders cannot deliver the same row twice.
async function attemptDelivery(row: LogRow): Promise<"sent" | "failed" | "claimed"> {
  const claimed = await db().emailLog.updateMany({
    where: { id: row.id, status: "queued", attempts: row.attempts, nextRetryAt: { lte: new Date() } },
    data: { status: "sending", attempts: { increment: 1 } },
  });
  if (!claimed.count) return "claimed";
  const attempt = row.attempts + 1;
  // Fence completion writes so a late sender cannot overwrite a newer claim.
  const owned = { id: row.id, status: "sending", attempts: attempt };
  try {
    const rawToken = ["verify", "reset"].includes(row.kind) ? row.body.match(/[?&]token=([a-f0-9]{64})\b/)?.[1] : undefined;
    const accountToken = rawToken ? await db().accountToken.findUnique({ where: { id: digest(rawToken) } }) : null;
    if (emailExpired(row) || (rawToken && (!accountToken || accountToken.expiresAt <= new Date() || accountToken.kind !== row.kind))) {
      await db().emailLog.updateMany({ where: owned, data: {
        status: "failed", nextRetryAt: null,
        detail: ["verify", "reset"].includes(row.kind) ? "Account link expired or already used. Request a new email." : "Delivery window expired after 7 days. Contact the recipient before resending.",
      } });
      return "failed";
    }
    const smtp = await getMailTransport();
    const result = await smtp.sendMail({
      from: process.env.MAIL_FROM, to: row.recipient, subject: row.subject, text: row.body, html: toHtml(row.body),
      // A stable ID assists provider deduplication after an ambiguous timeout.
      // SMTP is at-least-once; a crash after acceptance can still cause a resend.
      messageId: `<${row.id}@${new URL(appUrl()).hostname}>`,
    });
    if (!result.accepted?.length) throw Object.assign(new Error("Recipient not accepted."), { code: "EENVELOPE", responseCode: 550 });
  } catch (error) {
    const failure = mailFailure(error);
    // Connection-level failures almost always mean the pooled socket went
    // stale — drop the transport so the retry reconnects instead of failing
    // on the same dead socket again.
    if (!failure.permanent) await resetMailTransport();
    const retryDelay = Math.max(emailRetryDelay(attempt), failure.retryAfterMs);
    await db().emailLog.updateMany({ where: owned, data: {
      status: failure.permanent ? "failed" : "queued", detail: failure.detail,
      nextRetryAt: failure.permanent ? null : new Date(Date.now() + retryDelay),
    } });
    return "failed";
  }
  // Do not treat a failed DB acknowledgement as a failed SMTP send and
  // immediately resend it. Leave the lease for recovery and log the DB error.
  const acknowledged = await db().emailLog.updateMany({ where: owned, data: { status: "sent", detail: "Accepted by the email provider.", nextRetryAt: null } });
  return acknowledged.count ? "sent" : "claimed";
}

export async function sendMail(user: { id?: string; email: string }, kind: string, vars: Record<string, string>, dedupeKey?: string) {
  if (!mailConfigured()) throw new AppError("Email delivery is not configured. Please contact the platform operator.", 503);
  const row = await enqueue(user, kind, vars, dedupeKey);
  if (!row) return "queued";
  const result = await attemptDelivery(row);
  if (result === "failed") throw new AppError("The email could not be sent. Check the delivery log for its status.", 503);
  return result === "sent" ? "sent" : "queued";
}

// Await persistence, then wake the worker immediately without making the user
// wait for SMTP handshakes or retries. The one-second scheduler recovers work
// after a restart; serverless deployments use after() plus the email cron.
// Wakes the queue without blocking the caller. In a request scope we use
// Next's after() so the platform (e.g. Vercel) keeps the function alive until
// the drain finishes; outside a request (scripts, tests) it falls back to a
// plain fire-and-forget promise.
export function wakeEmailQueue() {
  const drain = async () => {
    const started = Date.now();
    // A running drain may already have selected its final batch. Run another
    // pass after it finishes so a newly persisted email cannot miss its wakeup.
    if (globalThis.__emailQueueRun) await globalThis.__emailQueueRun.catch(reportEmailQueueError);
    return processEmailQueue({
      budgetMs: Math.max(0, 180_000 - (Date.now() - started)),
      retryWindowMs: process.env.VERCEL ? 10_000 : 0,
    }).catch(reportEmailQueueError);
  };
  try {
    after(drain);
  } catch {
    void drain();
  }
}

export async function sendMailResilient(user: { id?: string; email: string }, kind: string, vars: Record<string, string>, dedupeKey?: string) {
  // Keep notifications durable even while SMTP settings are being repaired.
  await enqueue(user, kind, vars, dedupeKey);
  // A deduplicated enqueue should also wake previously queued work.
  wakeEmailQueue();
}

const RETRY_BATCH = 25;
const RETRY_CLAIM_STALE_MS = 5 * 60_000;

// Sweeps the persistent queue: retries every email whose backoff has elapsed.
// Rows stuck in "sending" (interrupted by a restart) are reclaimed first.
// No grace period: atomic claims arbitrate inline sends and concurrent workers.
type QueueOptions = { budgetMs?: number; retryWindowMs?: number };
type QueueResult = { sent: number; retried: number; errors: number };
async function drainEmailQueue({ budgetMs = 180_000, retryWindowMs = 0 }: QueueOptions): Promise<QueueResult> {
  if (!configured() || !mailConfigured()) return { sent: 0, retried: 0, errors: 0 };
  const now = Date.now();
  const deadline = now + budgetMs;
  const retryUntil = now + retryWindowMs;
  // Leave room for DNS, connection setup, and the SMTP socket timeout before
  // the route's execution limit. Unclaimed rows remain durable for the cron.
  const canStart = () => Date.now() + 45_000 < deadline;
  await db().emailLog.updateMany({ where: { status: "sending", updatedAt: { lt: new Date(now - RETRY_CLAIM_STALE_MS) } }, data: { status: "queued", nextRetryAt: new Date(), detail: "Recovered interrupted delivery." } });
  let sent = 0, retried = 0, errors = 0;
  while (canStart()) {
    const due = await db().emailLog.findMany({
      where: { status: "queued", nextRetryAt: { lte: new Date() } },
      orderBy: { nextRetryAt: "asc" }, take: RETRY_BATCH,
      select: deliveryFields,
    });
    if (!due.length) {
      // On serverless, retry the first short backoffs in the same after()
      // invocation rather than waiting for the next cron tick.
      if (Date.now() >= retryUntil) break;
      const [next] = await db().emailLog.findMany({
        where: { status: "queued", nextRetryAt: { lte: new Date(retryUntil) } },
        orderBy: { nextRetryAt: "asc" }, take: 1, select: { nextRetryAt: true },
      });
      if (!next?.nextRetryAt) break;
      await delay(Math.max(1, next.nextRetryAt.getTime() - Date.now()));
      continue;
    }
    let index = 0, processed = 0;
    await Promise.all(Array.from({ length: Math.min(MAIL_CONCURRENCY, due.length) }, async () => {
      while (index < due.length && canStart()) {
        const row = due[index++];
        try {
          const result = await attemptDelivery(row);
          if (result === "sent") sent++;
          else if (result === "failed") retried++;
          if (result !== "claimed") processed++;
        } catch (error) {
          reportEmailQueueError(error);
          errors++;
          break;
        }
      }
    }));
    // Avoid a busy loop during DB errors or contention with another worker.
    if (errors || !processed) break;
  }
  return { sent, retried, errors };
}

declare global {
  var __emailRetryScheduler: NodeJS.Timeout | undefined;
  var __emailQueueRun: Promise<QueueResult> | undefined;
}
export function processEmailQueue(options: QueueOptions = {}) {
  if (!globalThis.__emailQueueRun) {
    globalThis.__emailQueueRun = drainEmailQueue(options).finally(() => { globalThis.__emailQueueRun = undefined; });
  }
  return globalThis.__emailQueueRun;
}

// Never overlap local drain runs; database claims also protect multiple servers.
export function startEmailRetryScheduler(intervalMs = 1000, initialDelayMs = 0) {
  if (globalThis.__emailRetryScheduler) return;
  const tick = () => { void processEmailQueue().catch(reportEmailQueueError); };
  const first = setTimeout(tick, initialDelayMs);
  first.unref();
  globalThis.__emailRetryScheduler = setInterval(tick, intervalMs);
  globalThis.__emailRetryScheduler.unref();
}

// Fired after a review is committed. Always await to persist the notification.
export async function sendReviewConfirmation(user: { id: string; email: string; displayName?: string | null }, reviewId: string, businessName: string) {
  await sendMailResilient(user, "review-confirmation", { name: user.displayName || user.email, business: businessName, url: `${appUrl()}/account` }, `review-confirmation:${reviewId}`);
}

export async function sendAccountEmail(user: { id: string; email: string; displayName?: string }, kind: "verify" | "reset") {
  const raw = token();
  const id = digest(raw);
  await db().accountToken.create({ data: { id, userId: user.id, kind, expiresAt: new Date(Date.now() + (kind === "reset" ? 3600_000 : 86400_000)) } });
  const url = `${appUrl()}/${kind === "verify" ? "verify-email" : "reset-password"}?token=${raw}`;
  // Delivery is queued and retried until it succeeds, so the token must stay
  // alive — deleting it would send the user a link that no longer works.
  await sendMailResilient(user, kind, { name: user.displayName || user.email, url });
}
