"use client";

import { useState } from "react";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export default function LoginPage() {
  const [username, setUsername] = useState("netadmin");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmitPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (res.ok) {
        const body = (await res.json()) as { mfaRequired?: boolean };
        if (body.mfaRequired) {
          setMfaRequired(true);
          setPassword("");
          return;
        }
        window.location.href = "/";
        return;
      }
      const problem = (await res.json().catch(() => null)) as { title?: string } | null;
      setError(problem?.title ?? "เข้าสู่ระบบไม่สำเร็จ");
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจสอบว่า API ทำงานที่พอร์ต 4000");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/mfa/verify", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": getCookie("nms_csrf") },
        body: JSON.stringify({ code }),
      });
      if (res.ok) {
        window.location.href = "/";
        return;
      }
      const problem = (await res.json().catch(() => null)) as { title?: string } | null;
      setError(problem?.title ?? "รหัส MFA ไม่ถูกต้อง");
    } catch {
      setError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-gray-50 p-6">
      <div className="card w-full max-w-sm p-6 shadow-sm">
        <div className="mb-1 text-xs font-semibold tracking-wide text-teal-700">MCRU-NMS</div>
        <h1 className="text-xl font-bold">{mfaRequired ? "ยืนยันรหัส MFA" : "เข้าสู่ระบบ"}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {mfaRequired ? `กรอกรหัส 6 หลักจากแอป Authenticator ของ ${username}` : "ระบบบริหารจัดการเครือข่าย มหาวิทยาลัยราชภัฏหมู่บ้านจอมบึง"}
        </p>

        {!mfaRequired ? (
          <form onSubmit={onSubmitPassword}>
            <label className="mt-6 block text-sm font-medium" htmlFor="username">
              ชื่อผู้ใช้
            </label>
            <input
              id="username"
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />

            <label className="mt-4 block text-sm font-medium" htmlFor="password">
              รหัสผ่าน
            </label>
            <input
              id="password"
              type="password"
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />

            {error ? <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div> : null}

            <button
              type="submit"
              disabled={busy}
              className="mt-5 w-full rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
            </button>
          </form>
        ) : (
          <form onSubmit={onSubmitCode}>
            <label className="mt-6 block text-sm font-medium" htmlFor="code">
              รหัส MFA (6 หลัก)
            </label>
            <input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="mono mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-center text-lg tracking-[0.3em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              maxLength={6}
              autoFocus
              required
            />

            {error ? <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div> : null}

            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="mt-5 w-full rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "กำลังยืนยัน…" : "ยืนยันและเข้าสู่ระบบ"}
            </button>
            <button
              type="button"
              className="mt-2 w-full rounded-md border border-gray-300 px-4 py-2 text-xs text-gray-600"
              onClick={() => {
                setMfaRequired(false);
                setCode("");
                setError(null);
              }}
            >
              กลับไปหน้าเข้าสู่ระบบ
            </button>
          </form>
        )}

        <p className="mt-4 text-xs text-gray-500">
          บัญชีตัวอย่างสำหรับพัฒนา: ดู <span className="mono">docs/phase4/README.md</span>
        </p>
      </div>
    </main>
  );
}
