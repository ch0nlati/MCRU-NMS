// สร้าง admin คนแรกสำหรับ production (ไม่ใช้ seed ข้อมูลตัวอย่าง)
// ใช้: BOOTSTRAP_ADMIN_USERNAME=admin BOOTSTRAP_ADMIN_PASSWORD='...' bun run tools/bootstrap-admin.ts
import { prisma } from "@mcru/db";
import { PERMISSIONS, ROLE_DEFS } from "@mcru/shared";

/** production bootstrap: สร้าง permission/role พื้นฐานโดยไม่ seed ข้อมูล demo */
async function ensureRbac() {
  for (const code of PERMISSIONS) {
    await prisma.permission.upsert({ where: { code }, update: {}, create: { code, description: code } });
  }
  const permissions = await prisma.permission.findMany({ select: { id: true, code: true } });
  const permissionId = new Map(permissions.map((p) => [p.code, p.id]));
  for (const def of ROLE_DEFS) {
    const role = await prisma.role.upsert({
      where: { code: def.code },
      update: { nameTh: def.nameTh },
      create: { code: def.code, nameTh: def.nameTh },
    });
    const wanted = def.permissions.map((code) => permissionId.get(code)).filter((id): id is string => Boolean(id));
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    if (wanted.length > 0) {
      await prisma.rolePermission.createMany({ data: wanted.map((permissionId) => ({ roleId: role.id, permissionId })), skipDuplicates: true });
    }
  }
}

const username = process.env.BOOTSTRAP_ADMIN_USERNAME ?? "admin";
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? "";
const fullName = process.env.BOOTSTRAP_ADMIN_NAME ?? "ผู้ดูแลระบบ";
const email = process.env.BOOTSTRAP_ADMIN_EMAIL ?? null;

await ensureRbac();

if (password.length < 12) {
  console.error("BOOTSTRAP_ADMIN_PASSWORD ต้องยาวอย่างน้อย 12 ตัวอักษร");
  process.exit(1);
}
const existing = await prisma.user.findUnique({ where: { username } });
if (existing) {
  console.error(`มีผู้ใช้ ${username} อยู่แล้ว — ไม่สร้างซ้ำ`);
  process.exit(1);
}
const role = await prisma.role.findUnique({ where: { code: "super_admin" } });
if (!role) {
  console.error("ไม่พบบทบาท super_admin — รัน db push/seed roles ก่อน");
  process.exit(1);
}
const user = await prisma.user.create({
  data: {
    username,
    fullName,
    email,
    passwordHash: await Bun.password.hash(password, { algorithm: "argon2id" }),
    roles: { create: [{ roleId: role.id }] },
  },
  select: { id: true, username: true },
});
console.log(`สร้างผู้ใช้ ${user.username} (${user.id}) ด้วยบทบาท super_admin แล้ว`);
await prisma.$disconnect();
