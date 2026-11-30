import { Elysia, t } from "elysia";
import { prisma } from "@mcru/db";
import { requirePermission, requireUser } from "../auth.ts";
import { writeAudit } from "../audit.ts";
import { badRequest, conflict, notFound } from "../errors.ts";
import { clientIp, isUniqueViolation } from "../helpers.ts";

export function userRoutes() {
  return new Elysia({ name: "user-routes" })
    /* ---------- user administration (Phase 5c) ---------- */
    .get("/api/v1/users", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "user.manage");
      const data = await prisma.user.findMany({
        orderBy: { username: "asc" },
        select: {
          id: true,
          username: true,
          fullName: true,
          email: true,
          isActive: true,
          mfaEnabled: true,
          lastLoginAt: true,
          roles: { select: { role: { select: { code: true, nameTh: true } } } },
        },
      });
      return { data };
    })
    .get("/api/v1/roles", async ({ request }) => {
      const user = await requireUser(request);
      requirePermission(user, "user.manage");
      return { data: await prisma.role.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, nameTh: true } }) };
    })
    .post(
      "/api/v1/users",
      async ({ request, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "user.manage");
        if (body.password.length < 10) badRequest("รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร");
        const roles = await prisma.role.findMany({ where: { code: { in: body.roles } } });
        if (roles.length !== body.roles.length) badRequest("มีบทบาทที่ไม่ถูกต้อง");
        try {
          const created = await prisma.user.create({
            data: {
              username: body.username.trim(),
              fullName: body.fullName.trim(),
              email: body.email?.trim() || null,
              passwordHash: await Bun.password.hash(body.password, { algorithm: "argon2id" }),
              roles: { create: roles.map((r) => ({ roleId: r.id })) },
            },
            select: { id: true, username: true, fullName: true, email: true, isActive: true, mfaEnabled: true },
          });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: clientIp(request),
            action: "user.create",
            entityType: "user",
            entityId: created.id,
            after: { username: created.username, roles: roles.map((r) => r.code) },
          });
          return { data: created };
        } catch (e) {
          if (isUniqueViolation(e)) conflict("username นี้มีอยู่แล้ว");
          throw e;
        }
      },
      {
        body: t.Object({
          username: t.String({ minLength: 3 }),
          fullName: t.String({ minLength: 1 }),
          email: t.Optional(t.String()),
          password: t.String({ minLength: 10 }),
          roles: t.Array(t.String()),
        }),
      },
    )
    .patch(
      "/api/v1/users/:id",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "user.manage");
        const target = await prisma.user.findUnique({
          where: { id: params.id },
          include: { roles: { include: { role: true } } },
        });
        if (!target) notFound("ผู้ใช้");
        if (target.id === user.id && body.isActive === false) badRequest("ปิดใช้งานบัญชีตนเองไม่ได้");
        const isSuper = target.roles.some((r) => r.role.code === "super_admin");
        if (isSuper && (body.isActive === false || (body.roles && !body.roles.includes("super_admin")))) {
          const others = await prisma.user.count({
            where: { isActive: true, id: { not: target.id }, roles: { some: { role: { code: "super_admin" } } } },
          });
          if (others === 0) conflict("ต้องมี super_admin ที่ใช้งานอย่างน้อย 1 คน");
        }
        const roles = body.roles ? await prisma.role.findMany({ where: { code: { in: body.roles } } }) : null;
        if (body.roles && roles && roles.length !== body.roles.length) badRequest("มีบทบาทที่ไม่ถูกต้อง");
        const updated = await prisma.user.update({
          where: { id: target.id },
          data: {
            ...(body.fullName !== undefined ? { fullName: body.fullName.trim() } : {}),
            ...(body.email !== undefined ? { email: body.email?.trim() || null } : {}),
            ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
            ...(roles
              ? { roles: { deleteMany: {}, create: roles.map((r) => ({ roleId: r.id })) } }
              : {}),
          },
          select: { id: true, username: true, fullName: true, email: true, isActive: true, mfaEnabled: true },
        });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "user.update",
          entityType: "user",
          entityId: target.id,
          before: { isActive: target.isActive, roles: target.roles.map((r) => r.role.code) },
          after: { isActive: updated.isActive, roles: roles?.map((r) => r.code) ?? target.roles.map((r) => r.role.code) },
        });
        return { data: updated };
      },
      {
        body: t.Object({
          fullName: t.Optional(t.String()),
          email: t.Optional(t.String()),
          isActive: t.Optional(t.Boolean()),
          roles: t.Optional(t.Array(t.String())),
        }),
      },
    )
    .post("/api/v1/users/:id/reset-mfa", async ({ request, params }) => {
      const user = await requireUser(request);
      requirePermission(user, "user.manage");
      const target = await prisma.user.findUnique({ where: { id: params.id } });
      if (!target) notFound("ผู้ใช้");
      const updated = await prisma.user.update({
        where: { id: target.id },
        data: { mfaEnabled: false, mfaSecret: null },
        select: { id: true, username: true, mfaEnabled: true },
      });
      await prisma.session.deleteMany({ where: { userId: target.id } });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "user.reset_mfa",
        entityType: "user",
        entityId: target.id,
        after: { mfaEnabled: false },
      });
      return { data: updated };
    })
    .post(
      "/api/v1/users/:id/reset-password",
      async ({ request, params, body }) => {
        const user = await requireUser(request);
        requirePermission(user, "user.manage");
        const target = await prisma.user.findUnique({ where: { id: params.id } });
        if (!target) notFound("ผู้ใช้");
        if (body.password.length < 10) badRequest("รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร");
        await prisma.user.update({
          where: { id: target.id },
          data: { passwordHash: await Bun.password.hash(body.password, { algorithm: "argon2id" }) },
        });
        await prisma.session.deleteMany({ where: { userId: target.id } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "user.reset_password",
          entityType: "user",
          entityId: target.id,
        });
        return { ok: true };
      },
      { body: t.Object({ password: t.String({ minLength: 10 }) }) },
    )
  ;
}
