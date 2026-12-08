CREATE TABLE "wlc_ap_snapshots" (
  "id" UUID NOT NULL,
  "mac" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "site" TEXT,
  "ip" TEXT,
  "model" TEXT,
  "state" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "wlc_ap_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "wlc_ap_snapshots_mac_key" ON "wlc_ap_snapshots"("mac");
