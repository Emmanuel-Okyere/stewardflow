-- AlterTable
ALTER TABLE "Department" ADD COLUMN "ownDeposit" BOOLEAN NOT NULL DEFAULT false;

-- Welfare is banked on its own
UPDATE "Department" SET "ownDeposit" = true WHERE upper("code") = 'WEL' OR lower("name") = 'welfare';

-- Saints Support Fund (S.S.F.): its own deposit, like the count sheet
INSERT INTO "Department" ("id", "name", "code", "description", "color", "ownDeposit")
SELECT 'dept_ssf', 'Saints Support Fund', 'SSF', 'Saints Support Fund and needy fund contributions', '#4f8a8b', true
WHERE NOT EXISTS (SELECT 1 FROM "Department" WHERE upper("code") = 'SSF' OR lower("name") = 'saints support fund');
