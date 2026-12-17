-- CreateTable
CREATE TABLE "RequestTitle" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestTitle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RequestTitle_category_key_key" ON "RequestTitle"("category", "key");


-- Start the list from the titles already used (latest spelling wins, counted by how often they were used)
INSERT INTO "RequestTitle" ("id", "category", "title", "key", "uses", "lastUsedAt", "isActive", "createdAt")
SELECT 'rt_' || md5(t."category" || ':' || k."key"), t."category",
       (ARRAY_AGG(regexp_replace(btrim(r."title"), '\s+', ' ', 'g') ORDER BY r."createdAt" DESC))[1],
       k."key", COUNT(*)::int, MAX(r."createdAt"), true, CURRENT_TIMESTAMP
FROM "Request" r
JOIN "RequestType" t ON t."id" = r."typeId"
CROSS JOIN LATERAL (SELECT lower(regexp_replace(btrim(r."title"), '\s+', ' ', 'g')) AS "key") k
WHERE btrim(r."title") <> ''
GROUP BY t."category", k."key"
ON CONFLICT ("category", "key") DO NOTHING;
