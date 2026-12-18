import Link from "next/link";
import { PageHeading } from "./shared";
import { PRIVACY_POLICIES, PRIVACY_POLICY_DATE, SUPPORT_EMAIL, type PrivacyPolicy } from "@/lib/privacy-policies";
import styles from "./privacy-policies.module.css";
import { LegalContent } from "./legal-content";

export function PrivacyContact() {
  return <p className={styles.contact}>For support or privacy requests, email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>;
}

export function PrivacyOverview() {
  return <div className="page-main"><div className="container narrow">
    <PageHeading eyebrow="PRIVACY AT REVIEW MATTERS" title="Your privacy matters." description="Learn how we handle your information based on how you use Review Matters." />
    <nav className={styles.policies} aria-label="Privacy policies">
      {PRIVACY_POLICIES.map(policy => <Link className={`panel ${styles.policyLink}`} key={policy.slug} href={`/${policy.slug}`}>
        <h2>{policy.title}</h2><p>{policy.description}</p><span>Read policy →</span>
      </Link>)}
    </nav>
    <PrivacyContact />
  </div></div>;
}

export function PrivacyDocument({ policy }: { policy: PrivacyPolicy }) {
  return <div className="page-main"><div className="container narrow">
    <Link href="/privacy" className={styles.back}>← All privacy policies</Link>
    <PageHeading eyebrow="REVIEW MATTERS PRIVACY" title={policy.title} />
    <article className={`panel prose ${styles.document}`}>
      <dl className={styles.metadata}>
        <div><dt>Platform</dt><dd>Review Matters</dd></div>
        <div><dt>Website</dt><dd><a href="https://reviewmatters.org">https://reviewmatters.org</a></dd></div>
        <div><dt>Effective Date</dt><dd><time dateTime="2026-12-01">{PRIVACY_POLICY_DATE}</time></dd></div>
        <div><dt>Last Updated</dt><dd><time dateTime="2026-12-01">{PRIVACY_POLICY_DATE}</time></dd></div>
      </dl>
      <LegalContent body={policy.body} sectionLabel="Policy sections" />
      <p>{policy.contactIntro}</p>
      <dl className={styles.metadata}>
        <div><dt>Platform</dt><dd>Review Matters</dd></div>
        <div><dt>Website</dt><dd><a href="https://reviewmatters.org">https://reviewmatters.org</a></dd></div>
        <div><dt>Privacy Contact</dt><dd><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></dd></div>
        <div><dt>{policy.supportLabel}</dt><dd><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></dd></div>
      </dl>
      <p>{policy.closing}</p>
    </article>
    <nav className={styles.related} aria-label="Other privacy policies">
      {PRIVACY_POLICIES.filter(item => item.slug !== policy.slug).map(item =>
        <Link key={item.slug} href={`/${item.slug}`}>{item.title} →</Link>)}
    </nav>
  </div></div>;
}
