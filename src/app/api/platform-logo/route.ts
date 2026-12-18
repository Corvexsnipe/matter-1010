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

function failure(error: unknown, message: string) {
  return Response.json({ error: error instanceof AppError ? error.message : message }, {
    status: error instanceof AppError ? error.status : 503, headers: errorHeaders,
  });
}

export async function GET(request: Request) {
  try {
    if (!configured()) throw new AppError("No custom platform logo is configured.", 404);
    const v = new URL(request.url).searchParams.get("v");
    const logo = await db().platformLogo.findUnique({ where: { id: "platform" }, select: { data: true, version: true } });
    if (!logo) throw new AppError("No custom platform logo is configured.", 404);
    if (v && v !== logo.version) throw new AppError("Logo version is no longer current.", 404);
    const cacheControl = v ? "public, max-age=31536000, immutable" : "no-store";
    return new Response(new Uint8Array(logo.data), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": cacheControl,
        "Content-Length": String(logo.data.length),
        "ETag": `"${logo.version}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return failure(error, "The platform logo is temporarily unavailable.");
  }
}

async function logoAdmin(request: Request) {
  assertSameOrigin(request);
  const user = await requireUser();
  requireRole(user, "ADMIN");
  await rateLimit("platform-logo", user.id, 20, 3600);
  await assertWritable();
  return user;
}

export async function POST(request: Request) {
  try {
    const user = await logoAdmin(request);
    const image = await sanitizeImage(await limitedBody(request, MAX_PLATFORM_LOGO_BYTES), MAX_PLATFORM_LOGO_BYTES);
    const version = randomBytes(16).toString("hex");
    await db().$transaction(async tx => {
      const data = { data: new Uint8Array(image), version };
      await tx.platformLogo.upsert({ where: { id: "platform" }, create: { id: "platform", ...data }, update: data });
      await tx.auditLog.create({ data: { actorId: user.id, action: "platform-logo-update", targetId: "platform", detail: "Platform logo replaced with a sanitized image." } });
    });
    clearQrCache();
    return Response.json({ message: "Platform logo updated.", version }, { headers: errorHeaders });
  } catch (error) {
    return failure(error, "The platform logo could not be saved. Please try again.");
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await logoAdmin(request);
    await db().$transaction(async tx => {
      await tx.platformLogo.deleteMany({ where: { id: "platform" } });
      await tx.auditLog.create({ data: { actorId: user.id, action: "platform-logo-reset", targetId: "platform", detail: "Default Review Matters branding restored." } });
    });
    clearQrCache();
    return Response.json({ message: "Default Review Matters logo restored.", version: null }, { headers: errorHeaders });
  } catch (error) {
    return failure(error, "The platform logo could not be reset. Please try again.");
  }
}
