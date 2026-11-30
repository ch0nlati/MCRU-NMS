"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export default function MfaPage() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/v1/auth/me")
      .then(async (res) => {
        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }
        const body = (await res.json()) as { user: { mfaEnabled: boolean } };
        setEnabled(body.user.mfaEnabled);
      })
      .catch(() => setError("โหลดสถานะบัญชีไม่ได้"));
  }, []);

  async function enroll() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/mfa/enroll", {
        method: "POST",
        headers: { "x-csrf-token": getCookie("nms_csrf") },
      });
      const body = (await res.json()) as { secret?: string; otpauthUri?: string; title?: string };
      if (!res.ok) {
        setError(body.title ?? "เริ่มลงทะเบียนไม่สำเร็จ");
        return;
      }
      setSecret(body.secret ?? null);
      setUri(body.otpauthUri ?? null);
    } finally {
      setBusy(false);
    }
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/mfa/confirm", {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": getCookie("nms_csrf") },
        body: JSON.stringify({ code }),
      });
      const body = (await res.json()) as { ok?: boolean; title?: string };
      if (!res.ok) {
        setError(body.title ?? "ยืนยันไม่สำเร็จ");
        return;
      }
      setEnabled(true);
      setMessage("เปิด MFA สำเร็จ — ครั้งถัดไปต้องกรอกรหัสจากแอป Authenticator");
      setSecret(null);
      setUri(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="text-sm">ความปลอดภัยบัญชี</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-6">
        <h1 className="text-2xl font-bold">การพิสูจน์ตัวตนสองขั้น (MFA)</h1>
        <p className="text-xs text-gray-500">อ้างอิงคู่มือ: 4.4 ข้อ 2 · นโยบายความมั่นคงปลอดภัยสารสนเทศ (TBD-ORG-08)</p>

        <div className="card mt-4 p-5">
          {enabled === null ? (
            <p className="text-sm text-gray-500">กำลังโหลด…</p>
          ) : enabled ? (
            <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
              บัญชีนี้เปิด MFA แล้ว — ต้องกรอกรหัส 6 หลักทุกครั้งที่เข้าสู่ระบบ
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-700">
                ยังไม่ได้เปิด MFA — แนะนำสำหรับบัญชีผู้ดูแลระบบ (ADM-05) ระบบจะสร้าง secret และให้เพิ่มในแอป Authenticator
              </p>
              {!secret ? (
                <button
                  onClick={enroll}
                  disabled={busy}
                  className="mt-4 rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {busy ? "กำลังสร้าง…" : "เริ่มลงทะเบียน MFA"}
                </button>
              ) : (
                <div className="mt-4 space-y-3">
                  <div>
                    <div className="text-xs text-gray-500">Secret (กรอกเองในแอป หากสแกน QR ไม่ได้)</div>
                    <div className="mono mt-1 break-all rounded-md bg-gray-100 px-3 py-2 text-sm">{secret}</div>
                  </div>
                  {uri ? (
                    <a className="text-xs text-teal-800 underline" href={uri}>
                      เปิดในแอป Authenticator (otpauth URI)
                    </a>
                  ) : null}
                  <form onSubmit={confirm} className="flex flex-wrap items-end gap-2">
                    <div>
                      <label className="block text-xs text-gray-500" htmlFor="code">รหัส 6 หลักจากแอป</label>
                      <input
                        id="code"
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        className="mono mt-1 w-36 rounded-md border border-gray-300 px-3 py-2 text-center tracking-[0.3em]"
                        inputMode="numeric"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy || code.length !== 6}
                      className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      ยืนยันและเปิด MFA
                    </button>
                  </form>
                </div>
              )}
            </>
          )}

          {message ? <div className="mt-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{message}</div> : null}
          {error ? <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div> : null}
        </div>

        <p className="mt-4 text-xs text-gray-500">
          หมายเหตุ: ระบบเก็บ secret แบบเข้ารหัส AES-256-GCM (MASTER_KEY) และไม่แสดงกลับหลังเปิดใช้งาน — หากทำมือถือหายต้องให้ผู้ดูแลรีเซ็ต
        </p>
      </main>
    </div>
  );
}
