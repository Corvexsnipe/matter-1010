import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, Check, MessageSquare, QrCode, ShieldCheck } from "lucide-react";
import { ActionForm, Field } from "@/components/forms";
import { PageHeading, SetupNotice } from "@/components/shared";
import { HowItWorks } from "@/components/how-it-works";
import { BusinessCTA } from "@/components/home";
import { PrivacyContact, PrivacyDocument, PrivacyOverview } from "@/components/privacy-policies";
import { PRIVACY_POLICIES } from "@/lib/privacy-policies";
import { ReviewerGuidelines } from "@/components/reviewer-guidelines";
import { REVIEWER_GUIDELINES } from "@/lib/reviewer-guidelines";
import { LegalDocument } from "@/components/legal-content";
import { LEGAL_SLUGS, legalPage } from "@/lib/legal-pages";

const titles: Record<string, string> = {
  ...Object.fromEntries(PRIVACY_POLICIES.map(policy => [policy.slug, policy.title])),
  [REVIEWER_GUIDELINES.slug]: REVIEWER_GUIDELINES.title,
  "sign-in": "Welcome back", register: "Your experience matters", "forgot-password": "Reset your password",
  "reset-password": "Choose a new password", "verify-email": "Verify your email", "resend-verification": "Verify your account",
  "how-it-works": "A little clarity changes everything.", "for-businesses": "Build a reputation worth knowing.",
  privacy: "Your privacy matters.", terms: "A fair space for every experience.", contact: "Let’s make things clearer.",
};
const authPages = ["sign-in", "register", "forgot-password", "reset-password", "verify-email", "resend-verification"];
export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const { page } = await params;
  const legal = LEGAL_SLUGS.has(page) ? await legalPage(page) : null;
  return { title: legal?.title || titles[page] || "Page not found", ...(legal ? { description: legal.description } : {}), ...(authPages.includes(page) ? { robots: { index: false, follow: false } } : { alternates: { canonical: `/${page}` } }) };
}
export default async function ContentPage({ params, searchParams }: { params: Promise<{ page: string }>; searchParams: Promise<{ token?: string; registered?: string }> }) {
  const { page } = await params;
  if (!(page in titles)) notFound();
  if (page === "privacy") return <PrivacyOverview />;
  if (LEGAL_SLUGS.has(page)) {
    const legal = await legalPage(page);
    // Terms always renders from the editable document; policy pages keep their
    // purpose-built layouts until an admin override replaces the content.
    if (legal && (legal.customized || page === "terms")) return <LegalDocument page={legal} />;
  }
  if (page === REVIEWER_GUIDELINES.slug) return <ReviewerGuidelines />;
  const policy = PRIVACY_POLICIES.find(policy => policy.slug === page);
  if (policy) return <PrivacyDocument policy={policy} />;
  const query = await searchParams;
  if (authPages.includes(page)) {
    const action = page === "sign-in" ? "login" : page;
    const label: Record<string, string> = { "sign-in": "Sign in", register: "Create your account", "forgot-password": "Send reset link", "reset-password": "Reset password", "verify-email": "Verify email address", "resend-verification": "Send verification link" };
    return <div className="page-main"><div className="container"><SetupNotice /><div className="auth-wrap"><div className="auth-intro"><span className="feature-icon"><MessageSquare size={28} /></span><span className="eyebrow purple">A PLACE FOR YOUR PERSPECTIVE</span><h1>Real experiences.<br /><span className="serif">Real perspective.</span></h1><p>Share what you know. Discover what matters. Help make the next decision a better one.</p><div className="auth-points"><span><Check size={16} /> Clear, consistent grades</span><span><Check size={16} /> Your voice, your experience</span><span><Check size={16} /> Proof is always optional</span></div></div><section className="panel auth-panel"><h2>{titles[page]}</h2><p>{page === "register" ? "Start with a personal account. You can claim a business after verifying your email." : page === "verify-email" ? "Confirm your email to submit reviews and claim a business." : "A little honesty goes a long way."}</p>
      {query.registered && <p className="notice success">Check your inbox for a verification link. You can sign in to manage your account.</p>}
      {["verify-email", "reset-password"].includes(page) && !query.token ? <p className="notice error">This page requires the secure link from your email. Request a new link below.</p> :
        <ActionForm action={action} label={label[page]} fixed={query.token ? { token: query.token } : {}}>
          {page === "register" && <Field label="Display name" name="displayName" minLength={2} maxLength={60} autoComplete="nickname" hint="This name appears beside your reviews." />}
          {["sign-in", "register", "forgot-password", "resend-verification"].includes(page) && <Field label="Email address" name="email" type="email" maxLength={254} autoComplete="email" />}
          {["sign-in", "register", "reset-password"].includes(page) && <Field label={page === "reset-password" ? "New password" : "Password"} name="password" type="password" minLength={page === "sign-in" ? undefined : 12} maxLength={72} autoComplete={page === "sign-in" ? "current-password" : "new-password"} hint={page === "sign-in" ? undefined : "At least 12 characters. Use a unique passphrase."} />}
          {page === "register" && <p style={{ fontSize: 10 }}>By creating an account, you agree to our <Link href="/terms" className="purple-text">Terms</Link> and acknowledge our <Link href="/privacy" className="purple-text">Privacy Policy</Link>.</p>}
        </ActionForm>}
      <div className="auth-links">{page !== "sign-in" && <Link href="/sign-in">Back to sign in</Link>}{page === "sign-in" && <><Link href="/register">Create an account</Link><span>·</span><Link href="/forgot-password">Forgot password?</Link></>}{page !== "resend-verification" && <Link href="/resend-verification">Resend verification email</Link>}{page === "reset-password" && <Link href="/forgot-password">Request a new reset link</Link>}</div>
    </section></div></div></div>;
  }
  if (page === "how-it-works") return <><div className="page-main" style={{ paddingBottom: 0 }}><div className="container"><PageHeading eyebrow="LESS GUESSWORK. MORE PERSPECTIVE." title={titles[page]} description="Understand the experience behind every grade. Here’s how discovery, scoring, and optional evidence work together." /></div></div><HowItWorks /><div className="container narrow prose" style={{ paddingBottom: 50 }}><section id="grading"><h2>The grading system, explained.</h2><p>Service Quality is always required. Customer Support is included only when the business enables it. Each selected category grade has a fixed point value.</p><table><thead><tr><th>Category grade</th><th>Points</th><th>Overall score range</th></tr></thead><tbody>{[["A+", "100", "90–100"], ["A", "80", "80–89.99"], ["B", "70", "70–79.99"], ["C", "50", "50–69.99"], ["D", "15", "Below 50"]].map(row => <tr key={row[0]}>{row.map(cell => <td key={cell}>{cell}</td>)}</tr>)}</tbody></table><p>With Customer Support enabled, the overall review score is the arithmetic mean of the two category point values. With it disabled, the score is the Service Quality point value.</p><div className="notice">For example: Service Quality A+ (100) and Customer Support B (70) produce (100 + 70) ÷ 2 = 85, an overall grade of A.</div><h3>Individual experience vs. business reputation</h3><p>A business’s score is the arithmetic mean of its eligible published review scores. Pending, rejected, and removed reviews do not count. The default minimum is one published review before a definitive overall grade appears; the platform may increase that minimum. Smaller samples are labeled provisional.</p><p>Category averages use only reviews that actually scored that category. If a business changes its Customer Support setting, historical scores stay as submitted. Public cards disclose the original scoring context where it differs from the current setting.</p></section><section id="proof"><h2>Proof adds context. It never guarantees authenticity.</h2><p>You can optionally attach up to four JPEG, PNG, or WebP images, up to 5 MB each. Product photos and photos of receipts or invoices are welcome when you have the right to share them. PDFs, executable files, and active documents are not accepted.</p><p>Before uploading, permanently redact names, addresses, card or bank details, signatures, order identifiers, and other personal information. Image metadata is stripped during processing, but visible private details still need to be removed by you.</p><p>Attachments are reviewed separately from reviews. Only approved attachments attached to published reviews are publicly available. Use “Check Proof” to view available evidence and report privacy concerns directly from the viewer.</p><h3>A fair conversation</h3><p>Reviews and business responses are moderated. Businesses may respond, but cannot change customer scores or remove criticism. One active review per customer per business helps keep each person’s experience from being counted repeatedly.</p><Link href="/explore" className="button primary" style={{ textDecoration: "none", color: "white" }}>Explore businesses</Link></section></div></>;
  if (page === "for-businesses") return <><div className="page-main"><div className="container"><div className="auth-wrap"><div className="auth-intro"><span className="eyebrow purple">YOUR REPUTATION HAS A HOME</span><h1>{titles[page]}</h1><p>Listen to customer experiences, respond thoughtfully, and make feedback part of your everyday business.</p><div className="button-row" style={{ marginTop: 25 }}><Link href="/claim" className="button primary">Register or claim a business</Link><Link href="/dashboard" className="button secondary">Open dashboard</Link></div></div><div className="panel"><span className="feature-icon"><QrCode size={28} /></span><h2>One profile. One QR code.<br />An open conversation.</h2><p>Each approved business gets a permanent profile and a unique QR code that points directly to it. Download a high-resolution PNG or SVG, or print a ready-to-use poster.</p><div className="auth-points"><span><BadgeCheck size={18} /> Transparent reputation and category scores</span><span><MessageSquare size={18} /> Respond to published customer reviews</span><span><ShieldCheck size={18} /> Secure, verified ownership permissions</span></div></div></div><div className="notice" style={{ marginTop: 40 }}>Ownership is reviewed by an administrator before dashboard access is granted. Registering a claim does not automatically verify or publish a business.</div></div></div><BusinessCTA /></>;
  if (page === "contact") return <div className="page-main"><div className="container narrow"><PageHeading eyebrow="WE’RE HERE TO LISTEN" title={titles[page]} description="Questions about your account, a business claim, or the platform? Leave a message for the Review Matters team." /><PrivacyContact /><SetupNotice /><div className="panel"><ActionForm action="contact" label="Send message"><div className="form-row"><Field label="Your name" name="name" minLength={2} maxLength={80} /><Field label="Email address" name="email" type="email" maxLength={254} /></div><Field label="Subject" name="subject" minLength={5} maxLength={150} /><label className="field"><span>Your message</span><textarea name="body" required minLength={20} maxLength={3000} rows={6} /></label><small>Do not include passwords, payment information, or identity documents. To report a review or attachment, use its Report button so we can identify it accurately.</small></ActionForm></div></div></div>;
  return notFound();
}
