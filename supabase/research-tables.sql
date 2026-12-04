-- Adds the two tables behind Product finder's watchlist. Only adds: no existing table, column or row is changed.
BEGIN;
-- CreateTable
CREATE TABLE "WatchedAsin" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "asin" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "imageUrl" TEXT,
    "cost" DECIMAL(12,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatchedAsin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AsinPrice" (
    "id" TEXT NOT NULL,
    "watchId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "price" DECIMAL(12,2),
    "rank" INTEGER,
    "sellers" INTEGER,

    CONSTRAINT "AsinPrice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WatchedAsin_orgId_asin_key" ON "WatchedAsin"("orgId", "asin");

-- CreateIndex
CREATE UNIQUE INDEX "AsinPrice_watchId_day_key" ON "AsinPrice"("watchId", "day");

-- AddForeignKey
ALTER TABLE "WatchedAsin" ADD CONSTRAINT "WatchedAsin_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AsinPrice" ADD CONSTRAINT "AsinPrice_watchId_fkey" FOREIGN KEY ("watchId") REFERENCES "WatchedAsin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Block the public REST API, like every other table.
ALTER TABLE "WatchedAsin" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AsinPrice" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "WatchedAsin", "AsinPrice" FROM anon, authenticated;
COMMIT;
