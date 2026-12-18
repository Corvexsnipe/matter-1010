import { randomBytes } from "node:crypto";
import { requireRole } from "@/lib/admin";
import { assertWritable } from "@/lib/actions";
import { MAX_PLATFORM_FAVICON_BYTES } from "@/lib/branding";
import { AppError, configured, db } from "@/lib/db";
import { platformFavicon, PLATFORM_FAVICON_SIZE } from "@/lib/favicon";
import { assertSameOrigin, rateLimit, requireUser } from "@/lib/security";
import { sanitizePlatformFavicon } from "@/lib/uploads";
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
    const requested = new URL(request.url).searchParams.get("v");
    const favicon = await platformFavicon();
    if (requested && (!favicon.custom || requested !== favicon.version)) throw new AppError("Favicon version is no longer current.", 404);
    return new Response(new Uint8Array(favicon.data), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": favicon.custom && requested ? "public, max-age=31536000, immutable" : "no-store",
        "Content-Length": String(favicon.data.length),
        "ETag": favicon.custom ? `"${favicon.version}"` : `"default-${PLATFORM_FAVICON_SIZE}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return failure(error, "The platform favicon is temporarily unavailable.");
  }
}

async function faviconAdmin(request: Request) {
  assertSameOrigin(request);
  const user = await requireUser();
  requireRole(user, "ADMIN");
  await rateLimit("platform-favicon", user.id, 20, 3600);
  if (!configured()) throw new AppError("Branding is unavailable until the database is configured.", 503);
  await assertWritable();
  return user;
}

export async function POST(request: Request) {
  try {
    const user = await faviconAdmin(request);
    const image = await sanitizePlatformFavicon(await limitedBody(request, MAX_PLATFORM_FAVICON_BYTES), MAX_PLATFORM_FAVICON_BYTES);
    const version = randomBytes(16).toString("hex");
    await db().$transaction(async tx => {
      const data = { data: new Uint8Array(image), version };
      await tx.platformFavicon.upsert({ where: { id: "platform" }, create: { id: "platform", ...data }, update: data });
      await tx.auditLog.create({ data: { actorId: user.id, action: "platform-favicon-update", targetId: "platform", detail: "Platform favicon replaced with a sanitized image." } });
    });
    return Response.json({ message: "Platform favicon updated.", version }, { headers: errorHeaders });
  } catch (error) {
    return failure(error, "The platform favicon could not be saved. Please try again.");
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await faviconAdmin(request);
    await db().$transaction(async tx => {
      await tx.platformFavicon.deleteMany({ where: { id: "platform" } });
      await tx.auditLog.create({ data: { actorId: user.id, action: "platform-favicon-reset", targetId: "platform", detail: "Default platform favicon restored." } });
    });
    return Response.json({ message: "Default Review Matters favicon restored.", version: null }, { headers: errorHeaders });
  } catch (error) {
    return failure(error, "The platform favicon could not be reset. Please try again.");
  }
}
