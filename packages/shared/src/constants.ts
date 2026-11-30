/** ค่าคงที่กลางของระบบ — ต้องตรงกับ Phase 1 (Traceability) และคู่มือ */

export const APP_NAME = "MCRU-NMS";
export const APP_NAME_TH = "ระบบบริหารจัดการเครือข่าย มหาวิทยาลัยราชภัฏหมู่บ้านจอมบึง";

export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const SEVERITY_LABEL_TH: Record<Severity, string> = {
  critical: "วิกฤต",
  high: "สูง",
  medium: "ปานกลาง",
  low: "ต่ำ",
};

export const INCIDENT_STATUSES = [
  "new",
  "assessed",
  "investigating",
  "vendor_escalated",
  "resolving",
  "verifying",
  "closed",
  "cancelled",
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const INCIDENT_STATUS_LABEL_TH: Record<IncidentStatus, string> = {
  new: "ใหม่",
  assessed: "ประเมินแล้ว",
  investigating: "กำลังตรวจหา",
  vendor_escalated: "ประสานผู้ให้บริการ",
  resolving: "กำลังแก้ไข",
  verifying: "กำลังทดสอบ",
  closed: "ปิด",
  cancelled: "ยกเลิก",
};

export const ALERT_STATES = ["open", "ack", "suppressed", "closed"] as const;
export type AlertState = (typeof ALERT_STATES)[number];

export const ALERT_STATE_LABEL_TH: Record<AlertState, string> = {
  open: "เปิด",
  ack: "รับทราบแล้ว",
  suppressed: "ถูกระงับ",
  closed: "ปิด",
};

export const INCIDENT_CHANNELS = [
  "nms",
  "siem",
  "service_desk",
  "phone",
  "other",
] as const;
export type IncidentChannel = (typeof INCIDENT_CHANNELS)[number];

export const INCIDENT_CHANNEL_LABEL_TH: Record<IncidentChannel, string> = {
  nms: "NMS (อัตโนมัติ)",
  siem: "SIEM/Wazuh",
  service_desk: "ระบบบริการออนไลน์",
  phone: "โทรศัพท์",
  other: "อื่น ๆ",
};

export const DEVICE_TYPES = [
  "router",
  "firewall",
  "core_switch",
  "distribution_switch",
  "access_switch",
  "wireless_controller",
  "access_point",
  "server",
  "appliance",
] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

export const DEVICE_TYPE_LABEL_TH: Record<DeviceType, string> = {
  router: "เราเตอร์",
  firewall: "ไฟร์วอลล์",
  core_switch: "สวิตช์หลัก",
  distribution_switch: "สวิตช์กระจาย",
  access_switch: "สวิตช์ปลายทาง",
  wireless_controller: "ตัวควบคุมไร้สาย",
  access_point: "อุปกรณ์กระจายสัญญาณไร้สาย",
  server: "เครื่องแม่ข่าย",
  appliance: "อุปกรณ์เครือข่าย",
};

export const DATA_ORIGINS = ["real", "simulated", "test"] as const;
export type DataOrigin = (typeof DATA_ORIGINS)[number];

/** สิทธิ์ทั้งหมด (Phase 2 §5.1) */
export const PERMISSIONS = [
  "dashboard.read",
  "inventory.read",
  "inventory.write",
  "discovery.write",
  "topology.read",
  "topology.write",
  "topology.read_ip",
  "alert.read",
  "alert.ack",
  "alert.write",
  "alert_rule.read",
  "alert_rule.propose",
  "alert_rule.approve",
  "incident.read",
  "incident.write",
  "incident.close",
  "rca.write",
  "rca.review",
  "change.read",
  "change.write",
  "change.approve",
  "change.close",
  "config.read",
  "config.write",
  "ipam.read",
  "ipam.write",
  "performance.read",
  "kpi.read",
  "kpi.write",
  "report.read",
  "report.write",
  "report.acknowledge",
  "checklist.read",
  "checklist.write",
  "accounting.read",
  "traffic.read",
  "legal.manage",
  "legal.approve",
  "security.read",
  "security.write",
  "user.manage",
  "role.manage",
  "audit.read",
  "audit.verify",
  "settings.manage",
  "oncall.manage",
  "calendar.write",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const APPROVER_PERMISSIONS: Permission[] = [
  "alert_rule.approve",
  "change.approve",
  "legal.approve",
  "rca.review",
  "report.acknowledge",
];

export const ROLE_DEFS: Array<{
  code: string;
  nameTh: string;
  permissions: Permission[];
}> = [
  {
    code: "super_admin",
    nameTh: "ผู้ดูแลระบบ",
    permissions: [...PERMISSIONS],
  },
  {
    code: "network_admin",
    nameTh: "ผู้ดูแลเครือข่าย",
    permissions: [
      "dashboard.read",
      "inventory.read",
      "inventory.write",
      "discovery.write",
      "topology.read",
      "topology.write",
      "topology.read_ip",
      "alert.read",
      "alert.ack",
      "alert_rule.read",
      "alert_rule.propose",
      "incident.read",
      "incident.write",
      "incident.close",
      "rca.write",
      "change.read",
      "change.write",
      "change.close",
      "config.read",
      "config.write",
      "ipam.read",
      "ipam.write",
      "performance.read",
      "accounting.read",
      "security.read",
      "kpi.read",
      "kpi.write",
      "report.read",
      "report.write",
      "checklist.read",
      "checklist.write",
      "calendar.write",
    ],
  },
  {
    code: "security_admin",
    nameTh: "ผู้ดูแลความปลอดภัย",
    permissions: [
      "dashboard.read",
      "inventory.read",
      "topology.read",
      "alert.read",
      "alert.ack",
      "incident.read",
      "security.read",
      "security.write",
      "accounting.read",
      "traffic.read",
      "legal.manage",
      "report.read",
      "checklist.read",
      "audit.read",
    ],
  },
  {
    code: "operator",
    nameTh: "ผู้ปฏิบัติงาน",
    permissions: [
      "dashboard.read",
      "inventory.read",
      "topology.read",
      "alert.read",
      "alert.ack",
      "incident.read",
      "incident.write",
      "change.read",
      "performance.read",
      "kpi.read",
      "checklist.read",
      "checklist.write",
      "report.read",
    ],
  },
  {
    code: "management",
    nameTh: "ผู้บริหาร/อ่านอย่างเดียว",
    permissions: [
      "dashboard.read",
      "inventory.read",
      "topology.read",
      "alert.read",
      "incident.read",
      "change.read",
      "performance.read",
      "kpi.read",
      "report.read",
      "security.read",
    ],
  },
  {
    code: "approver",
    nameTh: "ผู้อนุมัติ",
    permissions: APPROVER_PERMISSIONS,
  },
];

/** อ้างอิงคู่มือต่อโมดูล (ใช้แสดงบนหน้าจอ) */
export const MANUAL_REFS: Record<string, string> = {
  dashboard: "4.2.1, 4.2.2",
  incidents: "4.2.1",
  performance: "4.2.2",
  changes: "4.2.3",
  accounting: "4.2.4",
  security: "4.2.5",
  checklist: "ภาคผนวก ง",
  reports: "ภาคผนวก ค",
};
