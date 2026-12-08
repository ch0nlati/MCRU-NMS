# Wireless Controller ACC1

## อุปกรณ์

```text
hostname: ACC1
IP: 192.168.10.3
mode: Cloud (Huawei cloud management)
AP total: 741
AP online: 682
AP offline: 59
Clients: 1,309
```

## การเชื่อมต่อ

- SSH user: `nms`
- authentication: password
- password เก็บที่ `/opt/mcru-nms/secrets/wlc_nms_password` (mode 600)
- collector: `/opt/mcru-nms/scripts/wlc_collect.py`

## Collector

รันทุก 5 นาที:

```text
*/5 * * * * chonlati /usr/bin/python3 /opt/mcru-nms/scripts/wlc_collect.py
```

ข้อมูลถูกส่งเข้า:

```text
POST /internal/wlc/stats
```

และเก็บในตาราง `wlc_snapshots`

## Dashboard

การ์ด Access Point / ผู้ใช้ แสดง:

```text
AP ออนไลน์: 682/741
ผู้ใช้เชื่อมต่อ: 1,309
AP หลุด: 59
```

## หมายเหตุ

- WLC เป็น cloud-managed และปิด SNMP ไว้ จึงใช้ SSH CLI
- ไม่ได้เก็บรหัสผ่านในเอกสารนี้
- ต้องรักษา `/opt/mcru-nms/secrets/wlc_nms_password` ให้ปลอดภัย
