CREATE TABLE "wlc_station_snapshots" (
  "id" UUID NOT NULL,
  "mac" TEXT NOT NULL,
  "apId" INTEGER,
  "apName" TEXT NOT NULL,
  "radio" TEXT,
  "band" TEXT,
  "wifiType" TEXT,
  "rxTx" TEXT,
  "rssi" INTEGER,
  "vlan" INTEGER,
  "ip" TEXT,
  "ssid" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "wlc_station_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "wlc_station_snapshots_mac_key" ON "wlc_station_snapshots"("mac");
CREATE INDEX "wlc_station_snapshots_apName_idx" ON "wlc_station_snapshots"("apName");
CREATE INDEX "wlc_station_snapshots_ssid_idx" ON "wlc_station_snapshots"("ssid");
