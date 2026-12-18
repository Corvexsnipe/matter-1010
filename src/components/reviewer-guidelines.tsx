import Link from "next/link";
import { REVIEWER_GUIDELINES } from "@/lib/reviewer-guidelines";
import { SUPPORT_EMAIL } from "@/lib/privacy-policies";
import { LegalContent } from "./legal-content";
import { PageHeading } from "./shared";
import styles from "./privacy-policies.module.css";

export function ReviewerGuidelines() {
  const guidelines = REVIEWER_GUIDELINES;
  return <div className="page-main"><div className="container narrow">
    <PageHeading eyebrow="REVIEW MATTERS COMMUNITY" title={guidelines.title} />
    <article className={`panel prose ${styles.document}`}>
      <dl className={styles.metadata}>
        <div><dt>Platform</dt><dd>Review Matters</dd></div>
        <div><dt>Effective Date</dt><dd><time dateTime={guidelines.dateTime}>{guidelines.date}</time></dd></div>
        <div><dt>Last Updated</dt><dd><time dateTime={guidelines.dateTime}>{guidelines.date}</time></dd></div>
      </dl>
      <LegalContent body={guidelines.body} sectionLabel="Reviewer guideline sections" />
    </article>
    <p className={styles.contact}>Questions about these guidelines? Contact <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    <nav className={styles.related} aria-label="Related policies">
      <Link href="/reviewer-privacy-policy">Reviewer Privacy Policy →</Link>
      <Link href="/terms">Terms of use →</Link>
      <Link href="/contact">Contact support →</Link>
    </nav>
  </div></div>;
}
