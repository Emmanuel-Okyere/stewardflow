-- CreateTable
CREATE TABLE "AccountBankCheck" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountBankCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountBankCheck_accountId_date_idx" ON "AccountBankCheck"("accountId", "date");

-- AddForeignKey
ALTER TABLE "AccountBankCheck" ADD CONSTRAINT "AccountBankCheck_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "PaymentAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

