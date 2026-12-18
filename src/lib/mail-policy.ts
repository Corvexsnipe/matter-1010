// Backoff caps at 10 minutes: account emails are time-sensitive, so a provider
// hiccup must not defer delivery by an hour.
const RETRY_DELAYS = [2000, 5000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000];

export function emailExpired(row: { kind: string; createdAt: Date }, now = Date.now()) {
  const lifetime = row.kind === "reset" ? 3600_000 : row.kind === "verify" ? 86400_000 : 7 * 86400_000;
  return now - row.createdAt.getTime() >= lifetime;
}

export function emailRetryDelay(attempt: number) {
  return RETRY_DELAYS[Math.min(Math.max(attempt - 1, 0), RETRY_DELAYS.length - 1)];
}

// Never persist raw SMTP exceptions: some providers echo credentials, addresses
// or message contents in their errors.
export function mailFailure(error: unknown) {
  const value = error as { code?: unknown; responseCode?: unknown; command?: unknown; response?: unknown } | null;
  const code = typeof value?.code === "string" && /^E[A-Z_]{2,30}$/.test(value.code) ? value.code : "EDELIVERY";
  const responseCode = typeof value?.responseCode === "number" ? value.responseCode : undefined;
  const command = typeof value?.command === "string" ? value.command.toUpperCase() : "";
  const authentication = code === "EAUTH" || command.startsWith("AUTH");
  // Enhanced status 5.2.2 means a full mailbox, not an invalid recipient.
  // Read only the numeric status; never retain a provider's raw response.
  const mailboxFull = typeof value?.response === "string" && /^\s*\d{3}[ -]5\.2\.2\b/.test(value.response);
  const senderRejected = command.startsWith("MAIL FROM") && responseCode !== undefined && responseCode >= 500 && responseCode < 600;
  const permanent = !authentication && !mailboxFull && !senderRejected && responseCode !== undefined && responseCode >= 500 && responseCode < 600;
  const reason = authentication ? "SMTP authentication failed. Check the provider credentials."
    : mailboxFull ? "Recipient mailbox is full. Delivery will retry automatically."
    : senderRejected ? "Provider rejected the sender. Check sender verification and provider limits; delivery will retry."
    : permanent ? "Provider rejected the message. Check sender verification, recipient address and provider limits."
    : ["ETIMEDOUT", "ETIMEOUT"].includes(code) ? "SMTP connection or DNS lookup timed out."
    : ["EDNS", "ENOTFOUND", "EAI_AGAIN"].includes(code) ? "SMTP hostname could not be resolved."
    : "Temporary mail delivery failure.";
  return {
    permanent, authentication, retryAfterMs: authentication || mailboxFull || senderRejected ? 60_000 : 0,
    detail: `${reason} (${code}${responseCode ? ` / ${responseCode}` : ""})`,
  };
}
