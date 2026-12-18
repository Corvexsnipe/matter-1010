import { randomBytes } from "node:crypto";
import { requireRole } from "@/lib/admin";
import { assertWritable } from "@/lib/actions";
import { MAX_PLATFORM_LOGO_BYTES } from "@/lib/branding";
import { AppError, configured, db } from "@/lib/db";
import { clearQrCache } from "@/lib/qr";
import { assertSameOrigin, rateLimit, requireUser } from "@/lib/security";
import { sanitizeImage } from "@/lib/uploads";
import { limitedBody } from "@/lib/validation";

export const runtime = "nodejs";
const errorHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const QR_LOGO_ID = "qr";

function failure(error: unknown, message: string) {
  return Response.json({ error: error instanceof AppError ? error.message : message }, {
    status: error instanceof AppError ? error.status : 503, headers: errorHeaders,
  });
}

export async function GET(request: Request) {
  try {
    if (!configured()) throw new AppError("No QR logo is configured.", 404);
    const v = new URL(request.url).searchParams.get("v");
    // The QR generator uses the dedicated QR logo when present, otherwise the
    // platform logo — this endpoint mirrors that fallback for previews.
    const logo = await db().platformLogo.findUnique({ where: { id: QR_LOGO_ID }, select: { data: true, version: true } })
      ?? await db().platformLogo.findUnique({ where: { id: "platform" }, select: { data: true, version: true } });
    if (!logo) throw new AppError("No QR logo is configured.", 404);
    if (v && v !== logo.version) throw new AppError("Logo version is no longer current.", 404);
    return new Response(new Uint8Array(logo.data), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": v ? "public, max-age=31536000, immutable" : "no-store",
        "Content-Length": String(logo.data.length),
        "ETag": `"${logo.version}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return failure(error, "The QR logo is temporarily unavailable.");
  }
}

async function qrLogoAdmin(request: Request) {
  assertSameOrigin(request);
  const user = await requireUser();
  requireRole(user, "ADMIN");
  await rateLimit("platform-qr-logo", user.id, 20, 3600);
  await assertWritable();
  return user;
}

export async function POST(request: Request) {
  try {
    const user = await qrLogoAdmin(request);
    const image = await sanitizeImage(await limitedBody(request, MAX_PLATFORM_LOGO_BYTES), MAX_PLATFORM_LOGO_BYTES);
    const version = randomBytes(16).toString("hex");
    await db().$transaction(async tx => {
      const data = { data: new Uint8Array(image), version };
      await tx.platformLogo.upsert({ where: { id: QR_LOGO_ID }, create: { id: QR_LOGO_ID, ...data }, update: data });
      await tx.auditLog.create({ data: { actorId: user.id, action: "platform-qr-logo-update", targetId: QR_LOGO_ID, detail: "Business QR logo replaced with a sanitized image." } });
    });
    clearQrCache();
    return Response.json({ message: "Business QR logo updated.", version }, { headers: errorHeaders });
  } catch (error) {
    return failure(error, "The QR logo could not be saved. Please try again.");
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await qrLogoAdmin(request);
    await db().$transaction(async tx => {
      await tx.platformLogo.deleteMany({ where: { id: QR_LOGO_ID } });
      await tx.auditLog.create({ data: { actorId: user.id, action: "platform-qr-logo-reset", targetId: QR_LOGO_ID, detail: "Business QR logo removed; QR codes use the platform logo." } });
    });
    clearQrCache();
    return Response.json({ message: "Business QR logo removed. QR codes now use the platform logo.", version: null }, { headers: errorHeaders });
  } catch (error) {
    return failure(error, "The QR logo could not be reset. Please try again.");
  }
}
