import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@mcru/db";
import type { Permission } from "@mcru/shared";
import { ApiError } from "./errors.ts";
import { config } from "./config.ts";

export type CurrentUser = {
  id: string;
  username: string;
  fullName: string;
  roles: string[];
  permissions: Set<string>;
  sessionId: string;
};

const sessionInclude = {
  user: {
    include: {
      roles: {
        include: {
          role: {
            include: {
              permissions: { include: { permission: true } },
            },
          },
        },
      },
    },
  },
} as const;

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

async function loadSession(request: Request) {
  const token = parseCookies(request.headers.get("cookie"))["nms_session"];
  if (!token) return null;
  return prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: sessionInclude,
  });
}

function activeSession(session: Awaited<ReturnType<typeof loadSession>>): boolean {
  return Boolean(session && !session.revokedAt && session.expiresAt > new Date() && session.user.isActive);
}

function mapUser(session: NonNullable<Awaited<ReturnType<typeof loadSession>>>): CurrentUser {
  const permissions = new Set<string>();
  for (const ur of session.user.roles) {
    for (const rp of ur.role.permissions) permissions.add(rp.permission.code);
  }
  return {
    id: session.user.id,
    username: session.user.username,
    fullName: session.user.fullName,
    roles: session.user.roles.map((r) => r.role.code),
    permissions,
    sessionId: session.id,
  };
}

export async function getCurrentUser(request: Request): Promise<CurrentUser | null> {
  const session = await loadSession(request);
  if (!session || !activeSession(session) || session.pendingMfa) return null;
  return mapUser(session);
}

/** ใช้เฉพาะขั้นยืนยัน MFA: session ที่ยัง pending อยู่ */
export async function getPendingMfaSession(request: Request) {
  const session = await loadSession(request);
  if (!session || !activeSession(session) || !session.pendingMfa) return null;
  return { sessionId: session.id, user: session.user };
}

export async function requireUser(request: Request): Promise<CurrentUser> {
  const user = await getCurrentUser(request);
  if (!user) throw new ApiError(401, "UNAUTHENTICATED", "กรุณาเข้าสู่ระบบ");
  return user;
}

export function requirePermission(user: CurrentUser, permission: Permission): void {
  if (!user.permissions.has(permission)) {
    throw new ApiError(403, "FORBIDDEN", `ไม่มีสิทธิ์ ${permission} สำหรับการดำเนินการนี้`);
  }
}

export async function createSession(userId: string, request: Request, opts: { pendingMfa?: boolean } = {}) {
  const token = randomBytes(32).toString("hex");
  const csrf = randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + config.sessionHours * 3600_000);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const userAgent = request.headers.get("user-agent")?.slice(0, 300) ?? null;
  await prisma.session.create({
    data: { userId, tokenHash: sha256(token), expiresAt, ip, userAgent, pendingMfa: opts.pendingMfa ?? false },
  });
  return { token, csrf, expiresAt };
}

export async function revokeCurrentSession(request: Request) {
  const token = parseCookies(request.headers.get("cookie"))["nms_session"];
  if (!token) return;
  await prisma.session.updateMany({
    where: { tokenHash: sha256(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export function sessionCookieStrings(token: string, csrf: string): string[] {
  const secure = config.cookieSecure ? "; Secure" : "";
  const maxAge = config.sessionHours * 3600;
  return [
    `nms_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`,
    `nms_csrf=${csrf}; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`,
  ];
}

export function clearSessionCookies(): string[] {
  const secure = config.cookieSecure ? "; Secure" : "";
  return [
    `nms_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
    `nms_csrf=; Path=/; SameSite=Lax; Max-Age=0${secure}`,
  ];
}

export function assertCsrf(request: Request): void {
  const cookies = parseCookies(request.headers.get("cookie"));
  const cookie = cookies["nms_csrf"];
  const header = request.headers.get("x-csrf-token");
  if (!cookie || !header || cookie !== header) {
    throw new ApiError(403, "FORBIDDEN", "โทเคน CSRF ไม่ถูกต้องหรือหมดอายุ");
  }
}
