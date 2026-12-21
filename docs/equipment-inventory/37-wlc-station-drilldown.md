# WLC Station Drill-down

## หน้า

```text
/wlc/stations
```

เข้าจาก Dashboard:

```text
การ์ด Access Point / ผู้ใช้
→ คลิกจำนวน “ผู้ใช้เชื่อมต่อ”
```

## ข้อมูลที่แสดง

- STA MAC
- IP address
- AP name
- Band (2.4G / 5G)
- Wi-Fi type (11ax / 11ac / 11n)
- Rf/WLAN
- Rx/Tx (Mbps)
- RSSI (dBm)
- VLAN
- SSID

## ตัวกรอง

- ค้นหา MAC / IP / ชื่อ AP / SSID / VLAN
- Band 2.4G / 5G
- SSID

## API

```text
GET /api/v1/wlc/stations
GET /api/v1/wlc/stations?q=HW1B6&band=2.4G
GET /api/v1/wlc/stations?ssid=MCRU@WIFI
```

## Collector

`display station all` ถูก parse และส่งเข้า:

```text
POST /internal/wlc/stats
```

เก็บใน `wlc_station_snapshots` และแทนที่ทั้งชุดทุกครั้งที่ collector ทำงาน

## ข้อมูลจริงที่ตรวจ

```text
Clients: 516
5G: 438
2.4G: 78
SSID:
  MCRU@WIFI: 294
  MCRU WIFI: 206
  PTTS: 16
AP ที่มี client: 180
```

จำนวน client เปลี่ยนแปลงตามเวลา — ค่าใน Dashboard และหน้าดrill-down ใช้ snapshot ล่าสุดจาก WLC ACC1
