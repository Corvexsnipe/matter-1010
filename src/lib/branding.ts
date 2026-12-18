export const MAX_PLATFORM_LOGO_BYTES = 2 * 1024 * 1024;
export const PLATFORM_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const platformLogoUrl = (version: string) => `/api/platform-logo?v=${encodeURIComponent(version)}`;
export const platformQrLogoUrl = (version: string | null) => version ? `/api/platform-qr-logo?v=${encodeURIComponent(version)}` : "/api/platform-qr-logo";
export const BUSINESS_QR_WIDTH = 1600;
export const BUSINESS_QR_HEIGHT = 1860;

export const MAX_PLATFORM_FAVICON_BYTES = 800 * 1024;
export const PLATFORM_FAVICON_TYPES = PLATFORM_LOGO_TYPES;
export const platformFaviconUrl = (version: string | null) => version ? `/api/platform-favicon?v=${encodeURIComponent(version)}` : "/api/platform-favicon";
