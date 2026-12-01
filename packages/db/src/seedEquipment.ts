import { prisma } from "./index.ts";

const TYPES = [
  ["core_switch", "สวิตช์หลัก", 1],
  ["distribution_switch", "สวิตช์กระจาย", 2],
  ["access_switch", "สวิตช์ปลายทาง", 3],
  ["firewall", "ไฟร์วอลล์", 4],
  ["access_point", "AP", 5],
  ["wireless_controller", "ตัวควบคุมไร้สาย", 6],
  ["server", "เครื่องแม่ข่าย", 7],
  ["load_balancer", "Load Balancer", 8],
  ["internet_gateway", "Internet Gateway", 9],
  ["other", "อื่น ๆ", 10],
] as const;

const STATUSES = [
  ["manual", "ป้อนเอง"],
  ["verified", "ยืนยันแล้ว"],
  ["pending", "รอตรวจสอบ"],
  ["rejected", "ไม่ผ่านการตรวจสอบ"],
] as const;

const SOURCES = [
  ["manual", "บันทึกโดยผู้ใช้งาน"],
  ["imported", "นำเข้าจากไฟล์"],
  ["api", "รับข้อมูลจาก API"],
  ["simulated", "ข้อมูลจำลอง"],
] as const;

export async function seedEquipmentLookups() {
  for (const [code, nameTh, sortOrder] of TYPES) {
    await prisma.equipmentType.upsert({
      where: { code },
      update: { nameTh, sortOrder },
      create: { code, nameTh, sortOrder },
    });
  }
  for (const [code, nameTh] of STATUSES) {
    await prisma.equipmentStatus.upsert({
      where: { code },
      update: { nameTh },
      create: { code, nameTh },
    });
  }
  for (const [code, nameTh] of SOURCES) {
    await prisma.dataSource.upsert({
      where: { code },
      update: { nameTh },
      create: { code, nameTh },
    });
  }
  await prisma.location.upsert({
    where: { name: "ศูนย์ข้อมูล" },
    update: {},
    create: { name: "ศูนย์ข้อมูล", building: "อาคาร ICT" },
  });
  await prisma.location.upsert({
    where: { name: "อาคาร ICT" },
    update: {},
    create: { name: "อาคาร ICT", building: "อาคาร ICT" },
  });
}
