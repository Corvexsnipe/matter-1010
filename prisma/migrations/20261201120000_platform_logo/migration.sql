-- Platform branding is stored separately to keep image bytes out of settings queries.
CREATE TABLE "PlatformLogo" (
    "id" TEXT NOT NULL DEFAULT 'platform',
    "data" BYTEA NOT NULL,
    "version" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformLogo_pkey" PRIMARY KEY ("id")
);
