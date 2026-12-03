# Huawei Core — SSH/SNMP Integration

## SSH

- User: `nms`
- Key: `/home/chonlati/.ssh/id_rsa_huawei2048`
- Device ต้องใช้ legacy `ssh-rsa`:

```bash
ssh -o PubkeyAcceptedAlgorithms=+ssh-rsa \
  -i ~/.ssh/id_rsa_huawei2048 nms@10.98.11.2
```

- Imported public key `nms-huawei-rsa`
- `ssh user nms authentication-type rsa`
- `service-type stelnet`
- บันทึก config ลง flash แล้ว

## SNMP

- Device เปิด SNMP v2c
- สร้าง community สำหรับ NMS และ ACL 2000
- ACL อนุญาต `10.190.0.228` และ `10.190.1.20`
- test exporter:

```text
/snmp?target=10.98.11.2&module=if_mib&auth=nms_v2
→ ifAdminStatus / ifName / ifIndex
```

- Prometheus job: `mcru-snmp-huawei-core`
- target: `10.98.11.2`
- target health: `up=1`

## NMS DB

เพิ่มอุปกรณ์:

```text
name: MCRU-Core-Huawei
mgmtIp: 10.98.11.2
type: core_switch
layer: core
origin: real
```

Sync interface จาก Prometheus:

```text
interfaces: 109
```

สคริปต์: `scripts/sync-huawei-interfaces.py`

## สถานะ Dashboard ล่าสุด

```text
devices.total: 104
online: 56
offline: 48
interfaces: 109
provider: prometheus
healthy: true
traffic: null
```

`traffic` ยังเป็น null แม้ Prometheus มี `ifHCInOctets`/`ifHCOutOctets`
ต้องตรวจ mapping `ifName`/ช่วง rate เพิ่มเติม

## หมายเหตุ

- NMS server source `10.190.0.228`
- SNMP community ไม่บันทึกในเอกสาร
- ควรตรวจ `traffic` หลัง scrape ครบ 5 นาที
