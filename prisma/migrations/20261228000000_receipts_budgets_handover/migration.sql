-- AlterTable
ALTER TABLE "Department" ADD COLUMN     "formerElderId" TEXT,
ADD COLUMN     "formerElderUntil" TIMESTAMP(3),
ADD COLUMN     "nextElderFrom" TIMESTAMP(3),
ADD COLUMN     "nextElderId" TEXT;

-- AlterTable
ALTER TABLE "DeptPlan" ADD COLUMN     "returnedParts" TEXT;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "incoming" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PlanBudgetLine" ADD COLUMN     "adjustedAmount" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Request" ADD COLUMN     "needsReceipt" BOOLEAN;

-- CreateTable
CREATE TABLE "BudgetAdjustment" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "lineId" TEXT,
    "description" TEXT NOT NULL,
    "was" DOUBLE PRECISION NOT NULL,
    "now" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "byId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BudgetAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BudgetAdjustment_planId_idx" ON "BudgetAdjustment"("planId");

-- AddForeignKey
ALTER TABLE "BudgetAdjustment" ADD CONSTRAINT "BudgetAdjustment_planId_fkey" FOREIGN KEY ("planId") REFERENCES "DeptPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

