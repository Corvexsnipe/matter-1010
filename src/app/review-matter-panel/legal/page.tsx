import Link from "next/link";
import { panelUser } from "@/lib/admin";
import { db } from "@/lib/db";
import { LEGAL_PAGES } from "@/lib/legal-pages";

export default async function Legal() {
  await panelUser("ADMIN");
  const stored = await db().legalPage.findMany({ select: { slug: true, updatedAt: true } });
  const overrides = new Map(stored.map(row => [row.slug, row]));

  return <>
    <div className="page-heading"><span className="eyebrow purple">LEGAL & POLICIES</span><h1>Legal pages.</h1><p>Edit the public policies and legal documents. A saved page overrides the built-in default text; restoring a page returns it to the default.</p></div>
    <section className="panel">
      <table className="data-table"><thead><tr><th>Page</th><th>Public path</th><th>Status</th><th>Last updated</th><th></th></tr></thead><tbody>
        {LEGAL_PAGES.map(page => {
          const override = overrides.get(page.slug);
          return <tr key={page.slug}>
            <td><strong>{page.title}</strong><br /><span style={{ fontSize: 11, opacity: 0.65 }}>{page.description}</span></td>
            <td><Link className="text-link" href={`/${page.slug}`} target="_blank" rel="noopener noreferrer">/{page.slug}</Link></td>
            <td>{override ? <span className="badge warn">customized</span> : <span className="badge dim">default</span>}</td>
            <td>{override ? override.updatedAt.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "—"}</td>
            <td><Link className="text-link" href={`/review-matter-panel/legal/${page.slug}`}>Edit</Link></td>
          </tr>;
        })}
      </tbody></table>
      <p style={{ fontSize: 11.5, marginTop: 14 }}>Body text supports <code>## Heading</code> and <code>### Heading</code> sections, <code>**bold**</code> inline text, and <code>- </code> list items. Paragraphs are separated by blank lines. The privacy overview (/privacy) and contact page are structural pages and stay managed in the codebase.</p>
    </section>
  </>;
}
