import { db } from "@/lib/db";
import { PRIVACY_POLICIES } from "@/lib/privacy-policies";
import { REVIEWER_GUIDELINES } from "@/lib/reviewer-guidelines";

export type LegalPageDoc = {
  slug: string;
  title: string;
  description: string;
  body: string;
};

// Code-authored defaults. The body uses the limited markdown subset rendered
// by LegalContent: ##/### headings, **bold**, "- " lists, and paragraphs.
const TERMS_PAGE: LegalPageDoc = {
  slug: "terms",
  title: "Terms of Use",
  description: "Terms of use for accounts, reviews, business claims, and moderation on Review Matters.",
  body: `By creating an account or contributing to Review Matters, you agree to use the platform honestly, lawfully, and respectfully.

## Your account

Use an email address you control and keep your credentials secure. Do not impersonate others, create duplicate accounts to manipulate scores, or access another person's account. Email verification is required before submitting reviews or claims.

## Review policy

Reviews must describe your own experience with the business. Choose category grades fairly, provide useful context, and avoid threats, harassment, unlawful content, private information, or misleading statements. You may have one non-removed review per business. You cannot review a business you manage.

## Grades and evidence

Grades follow our published scoring method. Business aggregates summarize eligible published reviews and are not a guarantee of service quality or future results. Supporting attachments are optional and do not prove authenticity. Upload only images you are entitled to share, with sensitive details removed.

## Business ownership and responses

Claims require administrator verification. Do not misrepresent your authority to act for a business. Owners can update permitted profile details and submit responses; they cannot edit customer reviews, alter scores, or remove legitimate criticism.

## Moderation and availability

We may withhold, reject, or remove content that breaches these terms, suspend abusive accounts, and restrict unavailable businesses. Records may be retained for moderation history. To challenge a decision, contact the platform team with the relevant record details.

## Content rights

You retain ownership of your content. You grant Review Matters the permission needed to store, process, moderate, and display it as part of the service. Do not submit material that infringes another person's rights.

## Service limitations

The service is provided subject to availability. Reviews represent individual perspectives; use your own judgment when making decisions. Nothing in these terms excludes rights or liabilities that cannot lawfully be excluded.

## Get in touch

For account, ownership, moderation, or legal questions, contact Review Matters through the /contact page.`,
};

// Every public legal page admins can edit. Privacy overview (/privacy) stays
// code-rendered — it is an index of these documents, not content itself.
export const LEGAL_PAGES: LegalPageDoc[] = [
  TERMS_PAGE,
  { slug: REVIEWER_GUIDELINES.slug, title: REVIEWER_GUIDELINES.title, description: REVIEWER_GUIDELINES.description, body: REVIEWER_GUIDELINES.body },
  ...PRIVACY_POLICIES.map(policy => ({ slug: policy.slug, title: policy.title, description: policy.description, body: policy.body })),
];

export const LEGAL_SLUGS = new Set(LEGAL_PAGES.map(page => page.slug));

export type ResolvedLegalPage = LegalPageDoc & { updatedAt: Date | null; customized: boolean };

// Returns the stored override merged onto the code default, or the default
// itself when untouched. Null when the slug is not an editable legal page.
export async function legalPage(slug: string): Promise<ResolvedLegalPage | null> {
  const fallback = LEGAL_PAGES.find(page => page.slug === slug);
  if (!fallback) return null;
  const row = await (async () => { try { return await db().legalPage.findUnique({ where: { slug } }); } catch { return null; } })();
  if (!row) return { ...fallback, updatedAt: null, customized: false };
  return { slug: row.slug, title: row.title, description: row.description || fallback.description, body: row.body, updatedAt: row.updatedAt, customized: true };
}
