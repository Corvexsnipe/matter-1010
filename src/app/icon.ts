import { platformFavicon, PLATFORM_FAVICON_SIZE } from "@/lib/favicon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: PLATFORM_FAVICON_SIZE, height: PLATFORM_FAVICON_SIZE };
export const contentType = "image/png";

export default async function Icon() {
  const favicon = await platformFavicon();
  return new Response(new Uint8Array(favicon.data), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
