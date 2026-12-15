-- CreateTable
CREATE TABLE "OfferingItem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'OCCASIONAL',
    "localPct" DOUBLE PRECISION NOT NULL DEFAULT 100,
    "conferencePct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "districtPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfferingItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfferingWeek" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "preparedById" TEXT,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfferingWeek_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfferingEntry" (
    "id" TEXT NOT NULL,
    "weekId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "entered" TEXT,
    "localPct" DOUBLE PRECISION NOT NULL,
    "conferencePct" DOUBLE PRECISION NOT NULL,
    "districtPct" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "OfferingEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OfferingItem_name_key" ON "OfferingItem"("name");

-- CreateIndex
CREATE UNIQUE INDEX "OfferingWeek_date_key" ON "OfferingWeek"("date");

-- CreateIndex
CREATE INDEX "OfferingEntry_itemId_idx" ON "OfferingEntry"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "OfferingEntry_weekId_itemId_key" ON "OfferingEntry"("weekId", "itemId");

-- AddForeignKey
ALTER TABLE "OfferingWeek" ADD CONSTRAINT "OfferingWeek_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferingWeek" ADD CONSTRAINT "OfferingWeek_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferingEntry" ADD CONSTRAINT "OfferingEntry_weekId_fkey" FOREIGN KEY ("weekId") REFERENCES "OfferingWeek"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferingEntry" ADD CONSTRAINT "OfferingEntry_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "OfferingItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Starting offering items (adjust in Admin → Offering items)
INSERT INTO "OfferingItem" ("id", "name", "kind", "localPct", "conferencePct", "districtPct", "sortOrder") VALUES
  ('off_tithe',        'Tithes',                      'REGULAR',    0, 100,  0,  0),
  ('off_combined',     'Combined Budget',             'REGULAR',   50,  40, 10,  1),
  ('off_loose',        'Loose Offering',              'REGULAR',   50,  40, 10,  2),
  ('off_thanksgiving', 'Thanksgiving',                'REGULAR',   50,  40, 10,  3),
  ('off_children',     'Children Ministry',           'REGULAR',  100,   0,  0,  4),
  ('off_bible',        'Bible Society',               'OCCASIONAL',  0, 100,  0, 10),
  ('off_radio',        'Adventist Radio',             'OCCASIONAL',  0, 100,  0, 11),
  ('off_annual_tg',    'Annual Thanksgiving',         'OCCASIONAL', 70,  20, 10, 12),
  ('off_fasting',      '10 days fasting & prayers',   'OCCASIONAL',100,   0,  0, 13),
  ('off_all_night',    'All Night',                   'OCCASIONAL',100,   0,  0, 14),
  ('off_deacon',       'Deacon',                      'OCCASIONAL',100,   0,  0, 15),
  ('off_secretariat',  'Secretariat',                 'OCCASIONAL',100,   0,  0, 16),
  ('off_donation',     'Donation',                    'OCCASIONAL',100,   0,  0, 17),
  ('off_covenant',     'Covenant',                    'OCCASIONAL',100,   0,  0, 18),
  ('off_lords_supper', 'Lord''s Supper offering',     'OCCASIONAL',100,   0,  0, 19),
  ('off_youth_wop',    'Youth Week of Prayer',        'OCCASIONAL',100,   0,  0, 20),
  ('off_appeal',       'Appeal for support',          'OCCASIONAL',100,   0,  0, 21),
  ('off_health',       'Health',                      'OCCASIONAL',100,   0,  0, 22),
  ('off_silver',       'Silver Collection',           'OCCASIONAL',100,   0,  0, 23),
  ('off_21_days',      '21 Days of Prayer',           'OCCASIONAL',100,   0,  0, 24),
  ('off_funeral',      'Funeral',                     'OCCASIONAL',100,   0,  0, 25),
  ('off_pastor',       'Pastor''s Appreciation',      'OCCASIONAL',100,   0,  0, 26)
ON CONFLICT ("name") DO NOTHING;
