import Link from "next/link";
import { PageHeading } from "./shared";
import styles from "./privacy-policies.module.css";

function sectionId(heading: string) {
  return `section-${heading.split(".")[0]}`;
}

// Render only the headings, lists, bold, and paragraphs used by authored legal
// copy. React escapes all text; no raw HTML is rendered.
function inlineText(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong> : part);
}

export function LegalContent({ body, sectionLabel = "Document sections" }: { body: string; sectionLabel?: string }) {
  const blocks = body.split(/\n\n+/);
  const headingPrefix = /^#{2,3} /;
  const headings = blocks.filter(block => headingPrefix.test(block)).map(block => block.replace(headingPrefix, ""));
  return <>
    <details className={styles.contents}>
      <summary>On this page</summary>
      <nav aria-label={sectionLabel}><ul>{headings.map(heading =>
        <li key={heading}><a href={`#${sectionId(heading)}`}>{heading}</a></li>)}</ul></nav>
    </details>
    {blocks.map((block, index) => {
      if (headingPrefix.test(block)) {
        const heading = block.replace(headingPrefix, "");
        return <h2 key={index} id={sectionId(heading)}>{heading}</h2>;
      }
      if (/^\*\*(?:\d+\.\d+|Important:)[^*]+\*\*$/.test(block)) return <h3 key={index}>{block.slice(2, -2)}</h3>;
      if (block.startsWith("- ")) return <ul key={index}>{block.split("\n").map(item => <li key={item}>{inlineText(item.slice(2))}</li>)}</ul>;
      return <p key={index}>{inlineText(block)}</p>;
    })}
  </>;
}

// Standalone renderer for a legal page resolved from LegalPage storage or the
// code-authored default — used by /terms and any page an admin has overridden.
export function LegalDocument({ page }: { page: { title: string; description: string; body: string; updatedAt: Date | null } }) {
  return <div className="page-main"><div className="container narrow">
    <PageHeading eyebrow="LEGAL" title={page.title} description={page.description} />
    <div className="panel prose"><LegalContent body={page.body} />
      {page.updatedAt && <p style={{ marginTop: 24, fontSize: 12, opacity: 0.6 }}>Last updated {page.updatedAt.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}.</p>}
    </div>
    <p style={{ marginTop: 28, fontSize: 13 }}><Link href="/privacy" className="purple-text">All privacy policies</Link> · <Link href="/contact" className="purple-text">Contact us</Link></p>
  </div></div>;
}
