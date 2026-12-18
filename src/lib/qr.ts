import QRCode from "qrcode";
import sharp from "sharp";
import { canonicalProfile, configured, db, profileSlug } from "./db";
import { BUSINESS_QR_WIDTH, BUSINESS_QR_HEIGHT } from "./branding";

const QR_SIDE = 1420;
const QR_X = 88;
const QR_Y = 264;
const DARK = "#20201E";
const FALLBACK_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#975ff5"/><stop offset="1" stop-color="#6430d3"/></linearGradient></defs><rect width="48" height="48" rx="13" fill="url(#a)"/><path d="M13 13h22v17H23l-7 6v-6h-3z" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M19 20h10m-10 5h6" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>`;

// Immutable slug + format identifies the image. Authorization is always checked
// by the endpoint before consulting this bounded, process-local image cache.
// clearQrCache() is called whenever the platform logo is replaced.
const cache = new Map<string, Promise<string | Uint8Array>>();
let logoAsset: Promise<{ uri: string; width: number; height: number }> | null = null;

export function clearQrCache() {
  cache.clear();
  logoAsset = null;
}

type ImageAsset = { uri: string; width: number; height: number };

function image(asset: ImageAsset, x: number, y: number, width = asset.width, height = asset.height) {
  return `<image x="${x}" y="${y}" width="${width}" height="${height}" href="${asset.uri}" xlink:href="${asset.uri}"/>`;
}

const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Embed the typesetting so SVGs look identical in browsers and print software,
// including machines without the server's fonts. QR modules remain vector paths.
async function lettering(text: string, size: number, color: string, weight: number, tracking = 0): Promise<ImageAsset> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="${size * 2}"><text x="10" y="${size * 1.4}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" letter-spacing="${tracking}" fill="${color}">${xml(text)}</text></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).trim().png().toBuffer({ resolveWithObject: true });
  return { uri: `data:image/png;base64,${data.toString("base64")}`, width: info.width, height: info.height };
}

// Business domains vary in length, so render at the largest size that still
// fits the header width. Called once per cached card, so no extra cache needed.
const NAME_MAX_WIDTH = 1408;
async function nameLettering(name: string) {
  const display = name.trim().length > 64 ? `${name.trim().slice(0, 61).trimEnd()}…` : name.trim();
  let asset = await lettering(display, 76, DARK, 700, -1.5);
  for (const size of [68, 60, 52, 44, 36]) {
    if (asset.width <= NAME_MAX_WIDTH) break;
    asset = await lettering(display, size, DARK, 700, -1.5);
  }
  return asset;
}

let cardLettering: Promise<{ eyebrow: ImageAsset; prompt: ImageAsset; name: ImageAsset }> | null = null;
function loadLettering() {
  if (!cardLettering) {
    cardLettering = Promise.all([
      lettering("YOUR VOICE MAKES A DIFFERENCE", 26, "#786348", 600, 4),
      lettering("Scan to share your experience", 44, "#6B5A40", 600, -0.5),
      lettering("Review Matters", 86, DARK, 700, -2),
    ]).then(([eyebrow, prompt, name]) => ({ eyebrow, prompt, name }));
    cardLettering.catch(() => { cardLettering = null; });
  }
  return cardLettering;
}

function loadLogoAsset() {
  if (!logoAsset) {
    logoAsset = (async () => {
      const record = configured()
        ? await db().platformLogo.findUnique({ where: { id: "qr" }, select: { data: true } }).catch(() => null)
          ?? await db().platformLogo.findUnique({ where: { id: "platform" }, select: { data: true } }).catch(() => null)
        : null;
      const source = record?.data?.length ? Buffer.from(record.data) : await sharp(Buffer.from(FALLBACK_LOGO_SVG)).resize(512, 512).png().toBuffer();
      // Remove only uniform outer whitespace; preserve the artwork and aspect ratio.
      // The original uploaded asset is never modified.
      const { data, info } = await sharp(source).trim({ threshold: 0, lineArt: true }).png().toBuffer({ resolveWithObject: true });
      return { uri: `data:image/png;base64,${data.toString("base64")}`, width: info.width, height: info.height };
    })();
    logoAsset.catch(() => { logoAsset = null; });
  }
  return logoAsset;
}

async function brandedQrSvg(url: string, heading: ImageAsset, headingText: string) {
  const [qrSvg, logo, type] = await Promise.all([
    QRCode.toString(url, { errorCorrectionLevel: "H", margin: 4, type: "svg", color: { dark: DARK, light: "#FFFFFF" } }),
    loadLogoAsset(),
    loadLettering(),
  ]);
  const viewBox = qrSvg.match(/viewBox="([^"]+)"/)?.[1] || `0 0 ${QR_SIDE} ${QR_SIDE}`;
  const inner = qrSvg.replace(/<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  const aspect = logo.width / logo.height;

  // Keep the occluded area small; H correction is not a percentage-of-area
  // guarantee. Full-card decoding at preview/print sizes is covered by tests.
  const logoScale = Math.min(196 / logo.width, 196 / logo.height);
  const lw = logo.width * logoScale, lh = logo.height * logoScale;
  const pad = 12;
  const bw = lw + pad * 2, bh = lh + pad * 2;
  const centerX = QR_X + QR_SIDE / 2, centerY = QR_Y + QR_SIDE / 2;
  const bx = centerX - bw / 2, by = centerY - bh / 2;

  // Compact footer sits 24px below the white QR panel, after its quiet zone.
  const flh = Math.min(94, 220 / aspect);
  const flw = flh * aspect;
  const gap = 18;
  const bandCenterY = 1751;
  const groupX = (BUSINESS_QR_WIDTH - flw - gap - type.name.width) / 2;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${BUSINESS_QR_WIDTH}" height="${BUSINESS_QR_HEIGHT}" viewBox="0 0 ${BUSINESS_QR_WIDTH} ${BUSINESS_QR_HEIGHT}" role="img" aria-labelledby="card-title">
    <title id="card-title">${xml(headingText)} — Review Matters</title>
    <defs>
      <linearGradient id="paper" x2="1" y2="1"><stop stop-color="#FBF7EF"/><stop offset="1" stop-color="#EEE1CE"/></linearGradient>
      <clipPath id="card-clip"><rect width="1600" height="1860" rx="56"/></clipPath>
      <clipPath id="qr-panel"><rect x="${QR_X}" y="${QR_Y}" width="${QR_SIDE}" height="${QR_SIDE}" rx="28"/></clipPath>
    </defs>
    <rect width="1600" height="1860" fill="#FFFFFF"/>
    <rect width="1600" height="1860" rx="56" fill="url(#paper)"/>
    <g clip-path="url(#card-clip)" fill="none" stroke="#D6BC95" stroke-width="2" opacity=".5">
      <circle cx="1540" cy="36" r="100"/><circle cx="1540" cy="36" r="130"/><circle cx="1540" cy="36" r="160"/>
      <path d="M0 1760L100 1860M0 1800L60 1860"/>
    </g>
    <rect x="22" y="22" width="1556" height="1816" rx="40" fill="none" stroke="#CDB797" stroke-width="2"/>
    <rect x="64" y="65" width="7" height="170" rx="3.5" fill="#A48251"/>
    ${image(type.eyebrow, 96, 64)}
    ${image(heading, 94, 104)}
    ${image(type.prompt, 96, 196)}
    <rect x="${QR_X - 1}" y="${QR_Y - 1}" width="${QR_SIDE + 2}" height="${QR_SIDE + 2}" rx="30" fill="#FFFFFF" stroke="#D9C8AE" stroke-width="2"/>
    <g clip-path="url(#qr-panel)"><svg x="${QR_X}" y="${QR_Y}" width="${QR_SIDE}" height="${QR_SIDE}" viewBox="${viewBox}">${inner}</svg></g>
    <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${Math.min(26, bh / 5)}" fill="#FFFFFF"/>
    ${image(logo, centerX - lw / 2, centerY - lh / 2, lw, lh)}
    ${image(logo, groupX, bandCenterY - flh / 2, flw, flh)}
    ${image(type.name, groupX + flw + gap, bandCenterY - type.name.height / 2)}
    <path d="M96 1751H${groupX - 44}M${1600 - groupX + 44} 1751H1504" fill="none" stroke="#C4AC88" stroke-width="2"/>
  </svg>`;
}

export function businessQr(business: { slug: string; domain?: string | null }, format: "png" | "svg") {
  const slug = profileSlug(business);
  const key = `${slug}:${format}`;
  const existing = cache.get(key);
  if (existing) return existing;
  if (cache.size >= 128) cache.delete(cache.keys().next().value!);
  const image = (async () => {
    const svg = await brandedQrSvg(canonicalProfile(business), await nameLettering(slug), slug);
    if (format === "svg") return svg;
    return new Uint8Array(await sharp(Buffer.from(svg)).withMetadata({ density: 300 }).png({ compressionLevel: 9 }).toBuffer());
  })();
  cache.set(key, image);
  image.catch(() => { cache.delete(key); });
  return image;
}
