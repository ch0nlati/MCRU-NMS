# Daily Traffic Collector

## วัตถุประสงค์

ดึงค่าจราจรรายวันจาก Prometheus `ifHCInOctets` / `ifHCOutOctets`
แล้วบันทึกเข้า `traffic_daily` ของ NMS

## สคริปต์

```text
/opt/mcru-nms/scripts/collect-traffic-daily.py
```

รันด้วย:

```bash
python3 /opt/mcru-nms/scripts/collect-traffic-daily.py --days 1
```

- `--days 1` = วันก่อนหน้า
- `--days 5` = ย้อนหลัง 5 วัน
- ใช้ internal API `/internal/traffic/daily`
- source = `prometheus-snmp`

## Cron

ติดตั้งที่ `/etc/cron.d/mcru-traffic`:

```text
15 7 * * * chonlati flock -n /tmp/mcru-traffic.lock /usr/bin/python3 /opt/mcru-nms/scripts/collect-traffic-daily.py --days 1 >> /var/log/mcru-traffic.log 2>&1
```

เวลา 07:15 ตามเวลา server (หลัง UTC midnight)

## ผล backfill

```text
2026-12-03: 177 rows
2026-12-04: 177 rows
2026-12-05: 177 rows
2026-12-06: 177 rows
2026-12-07: 102 rows
total: 810 rows
```

## ตรวจสอบ

```text
traffic_daily rows: 810
จาก: 2026-12-03
ถึง: 2026-12-07
```

หลัง collector ทำงานครบ 90 วัน ความครบถ้วนจะเพิ่มขึ้นจริง
