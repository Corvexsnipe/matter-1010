-- Account-level IP tracking. IPs are stored as a keyed HMAC for correlation
-- plus a short-lived AES-256-GCM ciphertext staff can read back during the
-- retention window; the raw address is never persisted.
ALTER TABLE "User" ADD COLUMN "registrationIpHash" TEXT;
ALTER TABLE "User" ADD COLUMN "registrationIpHashVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "User" ADD COLUMN "registrationEncryptedIp" TEXT;
CREATE INDEX "User_registrationIpHash_idx" ON "User"("registrationIpHash");

-- Successful sign-ins only; failed attempts are never recorded here.
CREATE TABLE "LoginHistory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ipHash" TEXT,
    "ipHashVersion" INTEGER NOT NULL DEFAULT 1,
    "encryptedIp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginHistory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LoginHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "LoginHistory_ipHash_idx" ON "LoginHistory"("ipHash");
CREATE INDEX "LoginHistory_userId_createdAt_idx" ON "LoginHistory"("userId", "createdAt");
