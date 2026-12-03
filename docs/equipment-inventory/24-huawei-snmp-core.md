# Huawei Core โ€” SSH/SNMP Integration

## SSH

- User: `nms`
- Key: `/home/chonlati/.ssh/id_rsa_huawei2048`
- Device เธ•เนเธญเธเนเธเน legacy `ssh-rsa`:

```bash
ssh -o PubkeyAcceptedAlgorithms=+ssh-rsa \
  -i ~/.ssh/id_rsa_huawei2048 nms@10.98.11.2
```

- Imported public key `nms-huawei-rsa`
- `ssh user nms authentication-type rsa`
- `service-type stelnet`
- เธเธฑเธเธ—เธถเธ config เธฅเธ flash เนเธฅเนเธง

## SNMP

- Device เน€เธเธดเธ” SNMP v2c
- เธชเธฃเนเธฒเธ community เธชเธณเธซเธฃเธฑเธ NMS เนเธฅเธฐ ACL 2000
- ACL เธญเธเธธเธเธฒเธ• `10.190.0.228` เนเธฅเธฐ `10.190.1.20`
- test exporter:

```text
/snmp?target=10.98.11.2&module=if_mib&auth=nms_v2
โ’ ifAdminStatus / ifName / ifIndex
```

- Prometheus job: `mcru-snmp-huawei-core`
- target: `10.98.11.2`
- target health: `up=1`

## NMS DB

เน€เธเธดเนเธกเธญเธธเธเธเธฃเธ“เน:

```text
name: MCRU-Core-Huawei
mgmtIp: 10.98.11.2
type: core_switch
layer: core
origin: real
```

Sync interface เธเธฒเธ Prometheus:

```text
interfaces: 109
```

เธชเธเธฃเธดเธเธ•เน: `scripts/sync-huawei-interfaces.py`

## เธชเธ–เธฒเธเธฐ Dashboard เธฅเนเธฒเธชเธธเธ”

```text
devices.total: 104
online: 56
offline: 48
interfaces: 109
provider: prometheus
healthy: true
traffic: 0.4% · 100GE2/0/0 · 2 points
```

`traffic` เธขเธฑเธเน€เธเนเธ null เนเธกเน Prometheus เธกเธต `ifHCInOctets`/`ifHCOutOctets`
เธ•เนเธญเธเธ•เธฃเธงเธ mapping `ifName`/เธเนเธงเธ rate เน€เธเธดเนเธกเน€เธ•เธดเธก

## เธซเธกเธฒเธขเน€เธซเธ•เธธ

- NMS server source `10.190.0.228`
- SNMP community เนเธกเนเธเธฑเธเธ—เธถเธเนเธเน€เธญเธเธชเธฒเธฃ
- เธเธงเธฃเธ•เธฃเธงเธ `traffic` เธซเธฅเธฑเธ scrape เธเธฃเธ 5 เธเธฒเธ—เธต
