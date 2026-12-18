-- Per product decision, account-level IPs are stored in plaintext for direct
-- staff visibility; the keyed HMAC is kept for shared-network correlation.
-- The encrypted copies added in 20261207090000 are superseded.
ALTER TABLE "User" ADD COLUMN "registrationIp" TEXT;
ALTER TABLE "User" DROP COLUMN "registrationEncryptedIp";
ALTER TABLE "LoginHistory" ADD COLUMN "ipAddress" TEXT;
ALTER TABLE "LoginHistory" DROP COLUMN "encryptedIp";
