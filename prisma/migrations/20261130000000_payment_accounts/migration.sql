-- AlterTable
ALTER TABLE "Request" ADD COLUMN     "settleAccountId" TEXT;

-- CreateTable
CREATE TABLE "PaymentAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "details" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAccount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAccount_name_key" ON "PaymentAccount"("name");

-- CreateIndex
CREATE INDEX "Request_settleAccountId_idx" ON "Request"("settleAccountId");

-- AddForeignKey
ALTER TABLE "Request" ADD CONSTRAINT "Request_settleAccountId_fkey" FOREIGN KEY ("settleAccountId") REFERENCES "PaymentAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Starting accounts (rename, add more or switch off in Admin → Payment accounts)
INSERT INTO "PaymentAccount" ("id", "name", "sortOrder") VALUES
  ('acct_main', 'Main account', 0),
  ('acct_auxiliary', 'Auxiliary account', 1),
  ('acct_welfare', 'Welfare account', 2)
ON CONFLICT ("name") DO NOTHING;
