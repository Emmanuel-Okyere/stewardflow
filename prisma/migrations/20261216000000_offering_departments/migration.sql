-- AlterTable
ALTER TABLE "OfferingItem" ADD COLUMN "departmentId" TEXT;

-- AddForeignKey
ALTER TABLE "OfferingItem" ADD CONSTRAINT "OfferingItem_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Link the offerings that departments record themselves (where the department exists)
UPDATE "OfferingItem" o SET "departmentId" = d."id" FROM "Department" d
WHERE o."departmentId" IS NULL AND (
     (o."name" = 'Children Ministry' AND (d."code" = 'CHM' OR d."name" = 'Children''s Ministries'))
  OR (o."name" = 'Deacon'            AND (d."code" = 'DEA' OR d."name" = 'Deacons'))
  OR (o."name" = 'Health'            AND (d."code" = 'HLT' OR d."name" = 'Health Ministry'))
  OR (o."name" = 'Funeral'           AND d."name" ILIKE 'Funeral%')
);
