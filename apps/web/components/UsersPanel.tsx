"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AdminUser } from "@/lib/api";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export function UsersPanel({
  users,
  roles,
  currentUserId,
}: {
  users: AdminUser[];
  roles: Array<{ code: string; nameTh: string }>;
  currentUserId: string;
}) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedRoles, setSelectedRoles] = useState<string[]>(["operator"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function call(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch(path, {
        method,
        headers: { "x-csrf-token": getCookie("nms_csrf"), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        setError((payload as { title?: string } | null)?.title ?? "ดำเนินการไม่สำเร็จ");
        return false;
      }
      return true;
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!(await call("/api/v1/users", "POST", { username, fullName, email: email || undefined, password, roles: selectedRoles }))) return;
    setUsername("");
    setFullName("");
    setEmail("");
    setPassword("");
    setOk("สร้างผู้ใช้แล้ว");
    router.refresh();
  }

  async function toggle(user: AdminUser) {
    if (!(await call(`/api/v1/users/${user.id}`, "PATCH", { isActive: !user.isActive }))) return;
    setOk(user.isActive ? "ปิดใช้งานแล้ว" : "เปิดใช้งานแล้ว");
    router.refresh();
  }

  async function resetMfa(user: AdminUser) {
    if (!confirm(`รีเซ็ต MFA ของ ${user.username}? session ทั้งหมดจะถูกยกเลิก`)) return;
    if (!(await call(`/api/v1/users/${user.id}/reset-mfa`, "POST"))) return;
    setOk("รีเซ็ต MFA แล้ว");
    router.refresh();
  }

  async function resetPassword(user: AdminUser) {
    const pwd = window.prompt(`รหัสผ่านใหม่ของ ${user.username} (≥10 ตัวอักษร)`);
    if (!pwd) return;
    if (!(await call(`/api/v1/users/${user.id}/reset-password`, "POST", { password: pwd }))) return;
    setOk("ตั้งรหัสผ่านใหม่แล้ว (session เดิมถูกยกเลิก)");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {ok ? <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">{ok}</div> : null}
      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div> : null}

      <form onSubmit={create} className="card p-4">
        <h2 className="text-sm font-semibold">สร้างผู้ใช้</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-5">
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username" />
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="ชื่อ-นามสกุล" />
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="อีเมล (ไม่บังคับ)" />
          <input className="rounded-md border border-gray-300 px-2 py-1.5 text-sm" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="รหัสผ่าน ≥10" />
          <button disabled={busy || !username.trim() || !fullName.trim() || password.length < 10} className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">สร้าง</button>
        </div>
        <div className="mt-2 flex flex-wrap gap-3">
          {roles.map((r) => (
            <label key={r.code} className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={selectedRoles.includes(r.code)}
                onChange={(e) => setSelectedRoles((prev) => (e.target.checked ? [...prev, r.code] : prev.filter((c) => c !== r.code)))}
              />
              {r.nameTh} <span className="text-gray-400">({r.code})</span>
            </label>
          ))}
        </div>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-gray-200 bg-gray-50 text-left text-xs text-gray-500"><th className="px-3 py-2">ผู้ใช้</th><th className="px-3 py-2">บทบาท</th><th className="px-3 py-2">MFA</th><th className="px-3 py-2">สถานะ</th><th className="px-3 py-2"></th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-gray-100 last:border-0">
                <td className="px-3 py-2 text-xs"><div className="font-medium">{u.username}</div><div className="text-gray-500">{u.fullName} · {u.email ?? "—"}</div></td>
                <td className="px-3 py-2 text-[11px]">{u.roles.map((r) => r.role.nameTh).join(", ")}</td>
                <td className="px-3 py-2 text-xs">{u.mfaEnabled ? "เปิด" : "ปิด"}</td>
                <td className="px-3 py-2 text-xs">{u.isActive ? "ใช้งาน" : "ปิดใช้งาน"}</td>
                <td className="px-3 py-2 text-right">
                  <div className="flex flex-wrap justify-end gap-1">
                    <button disabled={busy || u.id === currentUserId} className="rounded-md border border-gray-300 px-2 py-1 text-[11px] disabled:opacity-40" onClick={() => toggle(u)}>{u.isActive ? "ปิด" : "เปิด"}</button>
                    <button disabled={busy || !u.mfaEnabled} className="rounded-md border border-orange-300 px-2 py-1 text-[11px] text-orange-700 disabled:opacity-40" onClick={() => resetMfa(u)}>รีเซ็ต MFA</button>
                    <button disabled={busy} className="rounded-md border border-gray-300 px-2 py-1 text-[11px]" onClick={() => resetPassword(u)}>รหัสใหม่</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
