-- AlterTable
ALTER TABLE "AccountYear" ADD COLUMN     "parts" JSONB;


-- The Saints Support Fund banks separately, so it gets its own payment account (only where SSF is set up)
INSERT INTO "PaymentAccount" ("id", "name", "sortOrder", "isActive", "createdAt")
SELECT 'acct_ssf', 'SSF account', 3, true, CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Department" WHERE "code" = 'SSF')
ON CONFLICT ("name") DO NOTHING;
