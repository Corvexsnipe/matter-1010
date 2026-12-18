import { hasRole, panelUser } from "@/lib/admin";
import { db } from "@/lib/db";
import { mailConfigured, DEFAULT_TEMPLATES } from "@/lib/mail";
import { emailExpired } from "@/lib/mail-policy";
import { ActionForm, Field } from "@/components/forms";
import { EmptyState } from "@/components/shared";

export default async function Notifications() {
  const me = await panelUser("ADMIN");
  const [templates, logs] = await Promise.all([
    db().emailTemplate.findMany({ orderBy: { key: "asc" } }),
    db().emailLog.findMany({ orderBy: { createdAt: "desc" }, take: 40 }),
  ]);
  const overrides = new Map(templates.map(t => [t.key, t]));
  const canSuper = hasRole(me, "SUPER_ADMIN");

  return <>
    <div className="page-heading"><span className="eyebrow purple">NOTIFICATIONS & EMAIL</span><h1>Templates and delivery.</h1><p>Templates support {"{{name}}"} and {"{{url}}"} placeholders. In-app notifications are separate and always sent.</p></div>
    <p className={`notice ${mailConfigured() ? "success" : "warning"}`} role="status">
      {mailConfigured() ? "SMTP settings are present. Provider authentication and inbox delivery must be checked separately." : "SMTP is not configured — queued notifications will wait until SMTP_HOST and MAIL_FROM are set."} Credentials are never shown here.
    </p>

    <section className="panel" style={{ margin: "16px 0" }}>
      <div className="panel-section-heading"><h3>Delivery log</h3><form action="/review-matter-panel/notifications"><button type="submit" className="text-button">Refresh status</button></form></div>
      <p>New emails are queued for immediate sending. Temporary failures retry automatically for up to seven days, with delays capped at ten minutes. Verification emails expire after 24 hours and password reset emails after one hour. The next attempt runs when a worker picks up the due email.</p>
      <p style={{ marginTop: 8 }}>“Provider accepted” confirms SMTP acceptance, not inbox delivery. For missing emails, check spam and the provider’s bounce, suppression, and delivery logs. Failed emails require attention before retrying.</p>
      {logs.length === 0 ? <EmptyState title="No deliveries yet." description="Queued emails, delivery attempts, provider acceptance, and failures will appear here." /> :
        <table className="data-table" style={{ marginTop: 12 }}><thead><tr><th>When (UTC)</th><th>Kind</th><th>Recipient</th><th>Status</th><th>Detail</th><th>Action</th></tr></thead><tbody>
          {logs.map(l => <tr key={l.id}>
            <td><small>{l.createdAt.toISOString().replace("T", " ").slice(0, 19)}</small></td><td>{l.kind}</td><td>{l.recipient}</td>
            <td><span className={`badge ${l.status === "sent" ? "ok" : l.status === "failed" ? "err" : "warn"}`}>
              {l.status === "sent" ? "Provider accepted" : l.status === "queued" ? (l.attempts ? "Retry scheduled" : "Queued") : l.status === "sending" ? "Sending" : l.status}
            </span><small style={{ display: "block" }}>{l.attempts} {l.attempts === 1 ? "attempt" : "attempts"}</small></td>
            <td><small>{l.detail}
              {l.nextRetryAt && l.status === "queued" ? ` · next attempt ${l.nextRetryAt.toISOString().replace("T", " ").slice(0, 19)} UTC` : ""}
              {l.status === "sent" ? ` · accepted ${Math.max(0, Math.ceil((l.updatedAt.getTime() - l.createdAt.getTime()) / 1000))}s after queueing` : ""}
            </small></td>
            <td>{canSuper && l.status === "failed" && l.body && !emailExpired(l)
              ? <ActionForm action="admin-email-retry" fixed={{ id: l.id }} label="Retry email" confirm="Retry this email after checking the failure reason? A previous timed-out attempt may have been accepted by the provider." />
              : l.status === "failed" && emailExpired(l) ? <small>Expired — request a new email.</small> : "—"}</td>
          </tr>)}
        </tbody></table>}
    </section>

    <div className="panel-grid-2">
      {Object.entries(DEFAULT_TEMPLATES).map(([key, fallback]) => {
        const t = overrides.get(key);
        return <section className="panel" key={key}><h3>{key}</h3>
          <p style={{ fontSize: 11, margin: "6px 0 12px" }}>{fallback.description}{t && <> · customized {t.updatedAt.toLocaleDateString()}</>}</p>
          <ActionForm action="admin-template" fixed={{ key }} label="Save template">
            <Field label="Subject" name="subject" defaultValue={t?.subject || fallback.subject} minLength={3} maxLength={200} />
            <label className="field"><span>Body</span><textarea name="body" rows={7} required minLength={20} maxLength={4000} defaultValue={t?.body || fallback.body} /></label>
          </ActionForm>
          {canSuper && <ActionForm action="admin-template-test" fixed={{ key }} label={`Send test to ${me.email}`} confirm="Send a test email to your own address?" />}
        </section>;
      })}
    </div>

  </>;
}
