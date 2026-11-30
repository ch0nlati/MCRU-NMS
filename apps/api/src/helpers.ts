import { prisma } from "@mcru/db";
import { Prisma } from "@mcru/db";

export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

export function clientIp(request: Request): string {  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "127.0.0.1";
}

export function pageParams(query: Record<string, string | undefined>) {
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(query.pageSize ?? 50) || 50));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function meta(total: number, page: number, pageSize: number) {
  return { total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

export function jsonWithCookies(body: unknown, cookies: string[], status = 200): Response {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
}

export function userPayload(user: {
  id: string;
  username: string;
  fullName: string;
  roles: Array<{ role: { code: string; nameTh: string } }>;
  mfaEnabled?: boolean;
}) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    mfaEnabled: user.mfaEnabled ?? false,
    roles: user.roles.map((r) => ({ code: r.role.code, nameTh: r.role.nameTh })),
  };
}

export async function loadUserForLogin(username: string) {
  return prisma.user.findUnique({
    where: { username },
    include: {
      roles: {
        include: {
          role: {
            include: { permissions: { include: { permission: true } } },
          },
        },
      },
    },
  });
}

export function permissionsOf(user: NonNullable<Awaited<ReturnType<typeof loadUserForLogin>>>): string[] {
  const set = new Set<string>();
  for (const ur of user.roles) for (const rp of ur.role.permissions) set.add(rp.permission.code);
  return [...set].sort();
}
