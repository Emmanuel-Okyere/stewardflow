-- AlterTable
ALTER TABLE "Request" ADD COLUMN     "ackVia" TEXT,
ADD COLUMN     "ackWitness" TEXT,
ADD COLUMN     "ackWitnessSignatureKey" TEXT,
ADD COLUMN     "signById" TEXT,
ADD COLUMN     "signExpires" TIMESTAMP(3),
ADD COLUMN     "signName" TEXT,
ADD COLUMN     "signPhone" TEXT,
ADD COLUMN     "signToken" TEXT,
ADD COLUMN     "signVia" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Request_signToken_key" ON "Request"("signToken");

