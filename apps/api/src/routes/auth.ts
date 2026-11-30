import { Elysia, t } from "elysia";
import { prisma } from "@mcru/db";
import { ApiError, badRequest, conflict } from "../errors.ts";
import {
  createSession,
  revokeCurrentSession,
  sessionCookieStrings,
  clearSessionCookies,
  assertCsrf,
  sha256,
  getPendingMfaSession,
  requireUser,
} from "../auth.ts";
import { writeAudit } from "../audit.ts";
import { decryptSecret, encryptSecret } from "../crypto.ts";
import { generateTotpSecret, otpauthUri, verifyTotp } from "../totp.ts";
import {
  clientIp,
  jsonWithCookies,
  loadUserForLogin,
  permissionsOf,
  userPayload,
} from "../helpers.ts";

export function authRoutes(loginAttempts: Map<string, number[]>) {
  return new Elysia({ name: "auth-routes" })
    /* ---------- auth ---------- */
    .post(
      "/api/v1/auth/login",
      async ({ body, request }) => {
        const ip = clientIp(request);
        const now = Date.now();
        const attempts = (loginAttempts.get(ip) ?? []).filter((t) => now - t < 60_000);
        if (attempts.length >= 20) {
          throw new ApiError(429, "RATE_LIMITED", "พยายามเข้าสู่ระบบถี่เกินไป กรุณารอ 1 นาที");
        }
        attempts.push(now);
        loginAttempts.set(ip, attempts);

        const user = await loadUserForLogin(body.username);
        const ok = user && user.isActive && (await Bun.password.verify(body.password, user.passwordHash));
        if (!user || !ok) {
          await writeAudit({
            actorName: body.username,
            actorIp: ip,
            action: "auth.login.failed",
            entityType: "user",
            entityId: user?.id ?? null,
            reason: "รหัสผ่านไม่ถูกต้องหรือบัญชีถูกปิด",
          });
          throw new ApiError(401, "UNAUTHENTICATED", "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
        }

        if (user.mfaEnabled) {
          const pending = await createSession(user.id, request, { pendingMfa: true });
          await writeAudit({
            actorId: user.id,
            actorName: user.username,
            actorIp: ip,
            action: "auth.mfa.challenge",
            entityType: "user",
            entityId: user.id,
          });
          return jsonWithCookies(
            { mfaRequired: true, user: { username: user.username, fullName: user.fullName } },
            sessionCookieStrings(pending.token, pending.csrf),
          );
        }

        const session = await createSession(user.id, request);
        await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: ip,
          action: "auth.login.success",
          entityType: "user",
          entityId: user.id,
        });
        return jsonWithCookies(
          { user: { ...userPayload(user), permissions: permissionsOf(user) }, csrfToken: session.csrf },
          sessionCookieStrings(session.token, session.csrf),
        );
      },
      { body: t.Object({ username: t.String({ minLength: 1 }), password: t.String({ minLength: 1 }) }) },
    )
    .post(
      "/api/v1/auth/mfa/verify",
      async ({ body, request }) => {
        const pending = await getPendingMfaSession(request);
        if (!pending) throw new ApiError(401, "UNAUTHENTICATED", "ไม่พบเซสชันที่รอยืนยัน MFA หรือหมดอายุแล้ว");
        const secret = pending.user.mfaSecret ? decryptSecret(pending.user.mfaSecret) : null;
        if (!secret || !verifyTotp(secret, body.code)) {
          await writeAudit({
            actorId: pending.user.id,
            actorName: pending.user.username,
            actorIp: clientIp(request),
            action: "auth.mfa.failed",
            entityType: "user",
            entityId: pending.user.id,
          });
          throw new ApiError(401, "UNAUTHENTICATED", "รหัส MFA ไม่ถูกต้อง");
        }
        await prisma.session.update({ where: { id: pending.sessionId }, data: { pendingMfa: false } });
        await prisma.user.update({ where: { id: pending.user.id }, data: { lastLoginAt: new Date() } });
        await writeAudit({
          actorId: pending.user.id,
          actorName: pending.user.username,
          actorIp: clientIp(request),
          action: "auth.mfa.success",
          entityType: "user",
          entityId: pending.user.id,
        });
        const roles = pending.user.roles.map((ur) => ({ code: ur.role.code, nameTh: ur.role.nameTh }));
        const permissions = [
          ...new Set(pending.user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.code))),
        ].sort();
        return { user: { id: pending.user.id, username: pending.user.username, fullName: pending.user.fullName, mfaEnabled: true, roles, permissions } };
      },
      { body: t.Object({ code: t.String({ minLength: 6, maxLength: 8 }) }) },
    )
    .post("/api/v1/auth/logout", async ({ request }) => {
      await revokeCurrentSession(request);
      return jsonWithCookies({ ok: true }, clearSessionCookies());
    })
    .get("/api/v1/auth/me", async ({ request }) => {
      const user = await requireUser(request);
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        include: { roles: { include: { role: true } } },
      });
      if (!dbUser) throw new ApiError(401, "UNAUTHENTICATED", "ไม่พบบัญชีผู้ใช้");
      return { user: { ...userPayload(dbUser), permissions: [...user.permissions].sort() } };
    })
    .post("/api/v1/auth/mfa/enroll", async ({ request }) => {
      const user = await requireUser(request);
      const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
      if (!dbUser) throw new ApiError(401, "UNAUTHENTICATED", "ไม่พบบัญชีผู้ใช้");
      if (dbUser.mfaEnabled) conflict("บัญชีนี้เปิด MFA อยู่แล้ว");
      const secret = generateTotpSecret();
      await prisma.user.update({ where: { id: user.id }, data: { mfaSecret: encryptSecret(secret) } });
      await writeAudit({
        actorId: user.id,
        actorName: user.username,
        actorIp: clientIp(request),
        action: "auth.mfa.enroll",
        entityType: "user",
        entityId: user.id,
      });
      return { secret, otpauthUri: otpauthUri(secret, dbUser.username), issuer: "MCRU-NMS" };
    })
    .post(
      "/api/v1/auth/mfa/confirm",
      async ({ request, body }) => {
        const user = await requireUser(request);
        const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
        if (!dbUser?.mfaSecret) badRequest("ยังไม่ได้เริ่มลงทะเบียน MFA");
        if (dbUser.mfaEnabled) conflict("บัญชีนี้เปิด MFA อยู่แล้ว");
        const secret = decryptSecret(dbUser.mfaSecret);
        if (!verifyTotp(secret, body.code)) throw new ApiError(401, "UNAUTHENTICATED", "รหัส MFA ไม่ถูกต้อง");
        await prisma.user.update({ where: { id: user.id }, data: { mfaEnabled: true } });
        await writeAudit({
          actorId: user.id,
          actorName: user.username,
          actorIp: clientIp(request),
          action: "auth.mfa.enabled",
          entityType: "user",
          entityId: user.id,
        });
        return { ok: true };
      },
      { body: t.Object({ code: t.String({ minLength: 6, maxLength: 8 }) }) },
    )
  ;
}
