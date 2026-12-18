-- Platform favicon bytes are stored separately from settings and branding logos.
CREATE TABLE "PlatformFavicon" (
    "id" TEXT NOT NULL DEFAULT 'platform',
    "data" BYTEA NOT NULL,
    "version" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformFavicon_pkey" PRIMARY KEY ("id")
);
