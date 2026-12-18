import Link from "next/link";
import { notFound } from "next/navigation";
import { panelUser } from "@/lib/admin";
import { ActionForm, Field } from "@/components/forms";
import { LEGAL_PAGES, legalPage } from "@/lib/legal-pages";

export default async function LegalEdit({ params }: { params: Promise<{ slug: string }> }) {
  await panelUser("ADMIN");
  const { slug } = await params;
  const page = await legalPage(slug);
  const fallback = LEGAL_PAGES.find(item => item.slug === slug);
  if (!page || !fallback) notFound();

  return <>
    <div className="page-heading"><span className="eyebrow purple">LEGAL & POLICIES</span><h1>{page.title}</h1><p>Changes publish immediately at <Link className="text-link" href={`/${page.slug}`} target="_blank" rel="noopener noreferrer">/{page.slug}</Link>. {page.customized ? "This page currently uses custom text." : "This page currently shows the built-in default."}</p></div>
    <section className="panel">
      <ActionForm action="admin-legal" label="Save page" fixed={{ slug: page.slug }}>
        <Field label="Page title" name="title" defaultValue={page.title} minLength={3} maxLength={160} />
        <label className="field"><span>Meta description</span><input name="description" defaultValue={page.description} maxLength={300} /><small>Used for search listings. Leave empty to keep the default.</small></label>
        <label className="field"><span>Body</span><textarea name="body" required minLength={20} maxLength={60000} rows={28} defaultValue={page.body} style={{ fontFamily: "ui-monospace, monospace", fontSize: 12.5, lineHeight: 1.6 }} /><small>Supports <code>## Heading</code> / <code>### Heading</code> sections, <code>**bold**</code>, and <code>- </code> list items. Separate paragraphs with a blank line.</small></label>
      </ActionForm>
    </section>
    {page.customized && <section className="panel">
      <h3>Restore default</h3>
      <p style={{ fontSize: 12 }}>Delete the custom version and return this page to the built-in default text.</p>
      <ActionForm action="admin-legal-reset" label="Restore default text" confirm={`Restore /${page.slug} to the default text? Your custom version will be deleted.`} fixed={{ slug: page.slug }} />
    </section>}
    {!page.customized && <section className="panel"><h3>Current text</h3><p style={{ fontSize: 12 }}>The editor is pre-filled with the built-in default. Save to start customizing; a &ldquo;Restore default&rdquo; option will appear here once a custom version exists.</p></section>}
  </>;
}
