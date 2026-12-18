import dns from "node:dns";
import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import type SMTPPool from "nodemailer/lib/smtp-pool";

export const MAIL_CONCURRENCY = 3;
type MailTransport = nodemailer.Transporter<SMTPPool.SentMessageInfo, SMTPPool.Options>;
declare global {
  var __mailTransport: { key: string; value: Promise<MailTransport> } | undefined;
}

export function mailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.MAIL_FROM);
}

// Reuse authenticated TLS connections across messages and development reloads.
// The database queue, rather than Nodemailer's internal requeue, owns retries.
export function getMailTransport(): Promise<MailTransport> {
  const { SMTP_HOST: host = "", SMTP_USER: user, SMTP_PASSWORD: pass } = process.env;
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === "true";
  const key = createHash("sha256").update(JSON.stringify([host, port, secure, user, pass])).digest("hex");
  if (globalThis.__mailTransport?.key === key) return globalThis.__mailTransport.value;
  const previous = globalThis.__mailTransport;
  if (previous) void previous.value.then(smtp => smtp.close(), () => {});
  const value = (async () => {
    if (!host) throw new Error("SMTP host is missing.");
    // Use the OS resolver (VPN/local DNS may break c-ares) with a finite budget.
    let timer: NodeJS.Timeout | undefined;
    let address: string;
    try {
      address = await Promise.race([
        dns.promises.lookup(host).then(result => result.address),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(new Error("SMTP DNS lookup timed out."), { code: "ETIMEDOUT" })), 5000);
        }),
      ]);
    } finally { clearTimeout(timer); }
    const options = {
      pool: true as const, host: address, port, secure, requireTLS: !secure,
      tls: { servername: host },
      maxConnections: MAIL_CONCURRENCY, maxMessages: 100, maxRequeues: 0,
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
      ...(user ? { auth: { user, pass } } : {}),
    };
    return nodemailer.createTransport(options);
  })();
  globalThis.__mailTransport = { key, value };
  void value.catch(() => {
    if (globalThis.__mailTransport?.value === value) globalThis.__mailTransport = undefined;
  });
  return value;
}

// Drop the pooled transport after a send failure so the next attempt opens a
// fresh connection. Providers routinely kill idle pooled sockets; a reused
// dead socket is the most common cause of a "temporary" send failure.
export async function resetMailTransport() {
  const current = globalThis.__mailTransport;
  globalThis.__mailTransport = undefined;
  if (current) await current.value.then(smtp => smtp.close(), () => {});
}

export async function closeMailTransport() {
  const current = globalThis.__mailTransport;
  globalThis.__mailTransport = undefined;
  if (current) await current.value.then(smtp => smtp.close(), () => {});
}
