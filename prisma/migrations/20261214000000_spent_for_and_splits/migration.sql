-- AlterTable
ALTER TABLE "Department" ADD COLUMN     "spendsForOthers" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Request" ADD COLUMN     "forDepartmentId" TEXT;

-- CreateTable
CREATE TABLE "PaymentSplit" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "PaymentSplit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentSplit_requestId_idx" ON "PaymentSplit"("requestId");

-- CreateIndex
CREATE INDEX "PaymentSplit_accountId_idx" ON "PaymentSplit"("accountId");

-- CreateIndex
CREATE INDEX "Request_forDepartmentId_idx" ON "Request"("forDepartmentId");

-- AddForeignKey
ALTER TABLE "Request" ADD CONSTRAINT "Request_forDepartmentId_fkey" FOREIGN KEY ("forDepartmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentSplit" ADD CONSTRAINT "PaymentSplit_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentSplit" ADD CONSTRAINT "PaymentSplit_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "PaymentAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Administration spends on behalf of other departments
UPDATE "Department" SET "spendsForOthers" = true WHERE upper("code") = 'ADM' OR lower("name") = 'administration';

-- Payments already recorded against one account become a single split
INSERT INTO "PaymentSplit" ("id", "requestId", "accountId", "amount")
SELECT gen_random_uuid()::text, r."id", r."settleAccountId", COALESCE(r."settleAmount", r."amount")
FROM "Request" r
WHERE r."settleAccountId" IS NOT NULL AND r."settledAt" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "PaymentSplit" s WHERE s."requestId" = r."id");
