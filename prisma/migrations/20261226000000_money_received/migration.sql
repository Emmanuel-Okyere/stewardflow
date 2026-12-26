-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'SUPPORT';

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "receiptPrompt" DOUBLE PRECISION NOT NULL DEFAULT 3000;

-- AlterTable
ALTER TABLE "Request" ADD COLUMN     "ackAt" TIMESTAMP(3),
ADD COLUMN     "ackById" TEXT,
ADD COLUMN     "ackDueAt" TIMESTAMP(3),
ADD COLUMN     "ackName" TEXT,
ADD COLUMN     "ackPhone" TEXT,
ADD COLUMN     "ackSignatureKey" TEXT;

-- CreateIndex
CREATE INDEX "Request_ackDueAt_ackAt_idx" ON "Request"("ackDueAt", "ackAt");

