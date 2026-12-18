import { panelUser } from "@/lib/admin";
import { configured, db } from "@/lib/db";
import { PlatformLogoEditor } from "@/components/platform-logo-editor";
import { PlatformQrLogoEditor } from "@/components/platform-qr-logo-editor";
import { PlatformFaviconEditor } from "@/components/platform-favicon-editor";

export default async function PlatformBranding() {
  await panelUser("ADMIN");
  const [logo, qrLogo, favicon] = configured()
    ? await Promise.all([
        db().platformLogo.findUnique({ where: { id: "platform" }, select: { version: true } }).catch(() => null),
        db().platformLogo.findUnique({ where: { id: "qr" }, select: { version: true } }).catch(() => null),
        db().platformFavicon.findUnique({ where: { id: "platform" }, select: { version: true } }).catch(() => null),
      ])
    : [null, null, null];
  return <>
    <div className="page-heading"><span className="eyebrow purple">PLATFORM BRANDING</span><h1>Platform branding.</h1><p>Manage the logo, QR logo, and favicon visitors see across Review Matters. Only admins and super admins can make changes.</p></div>
    <section className="panel"><PlatformLogoEditor version={logo?.version ?? null} /></section>
    <section className="panel"><PlatformQrLogoEditor version={qrLogo?.version ?? null} /></section>
    <section className="panel"><PlatformFaviconEditor version={favicon?.version ?? null} /></section>
  </>;
}
