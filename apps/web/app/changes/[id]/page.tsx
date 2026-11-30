import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch, type Change, type ConfigBackupMeta, type Me } from "@/lib/api";
import { LogoutButton } from "@/components/LogoutButton";
import { ChangeActions } from "@/components/ChangeActions";

export const dynamic = "force-dynamic";

const STATUS_TH: Record<string, string> = {
  draft: "ร่าง",
  pending_approval: "รออนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ไม่อนุมัติ",
  in_progress: "กำลังดำเนินการ",
  completed: "เสร็จสิ้น",
  rolled_back: "Rollback",
};

function formatTime(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export default async function ChangeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await apiFetch<Me>("/api/v1/auth/me");
  if (me.status === 401) redirect("/login");
  const change = await apiFetch<{ data: Change }>(`/api/v1/changes/${id}`);
  if (change.status === 404) redirect("/changes");
  const data = change.data?.data;
  const backups = data ? await apiFetch<{ data: ConfigBackupMeta[] }>(`/api/v1/configs?deviceId=${data.deviceId}&limit=20`) : null;
  const permissions = me.data?.user.permissions ?? [];

  return (
    <div className="min-h-screen">
      <div className="bg-violet-900 px-4 py-1.5 text-center text-[11px] text-white">สภาพแวดล้อม: พัฒนา — ข้อมูลจำลอง · ไม่ใช่ระบบจริง</div>
      <header className="border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2">
          <Link href="/" className="text-sm font-bold text-teal-800">MCRU-NMS</Link>
          <span className="text-xs text-gray-400">/</span>
          <Link href="/changes" className="text-sm hover:underline">เปลี่ยนแปลงระบบ</Link>
          <span className="text-xs text-gray-400">/</span>
          <span className="mono text-sm">{data?.no ?? id}</span>
          <div className="ml-auto hidden text-xs text-gray-600 sm:block">{me.data?.user.fullName}</div>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-6">
        {!data ? (
          <div className="card p-6 text-sm text-red-800">โหลดข้อมูลไม่ได้ (สถานะ {change.status})</div>
        ) : (
          <>
            <div className="mb-4">
              <h1 className="text-2xl font-bold">{data.title}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                <span className="mono">{data.no}</span>
                <span>·</span>
                <span className="mono">{data.device.name}</span>
                <span>·</span>
                <span>{STATUS_TH[data.status] ?? data.status}</span>
                <span>·</span>
                <span>ความเสี่ยง {data.risk === "high" ? "สูง" : data.risk === "low" ? "ต่ำ" : "ปานกลาง"}</span>
              </div>
            </div>

            <div className="card mb-4 grid gap-3 p-4 text-xs sm:grid-cols-2">
              <div><div className="text-gray-500">เหตุผล</div><div>{data.reason ?? "—"}</div></div>
              <div><div className="text-gray-500">ผลกระทบ</div><div>{data.impact ?? "—"}</div></div>
              <div><div className="text-gray-500">ช่วงเวลา</div><div>{formatTime(data.windowStart)} → {formatTime(data.windowEnd)}</div></div>
              <div><div className="text-gray-500">แผนย้อนกลับ</div><div>{data.rollbackPlan ?? "—"}</div></div>
              <div><div className="text-gray-500">Backup ที่แนบ</div><div className="mono">{data.backup?.filename ?? "— ยังไม่แนบ"} {data.backup?.gitCommit ? `· ${data.backup.gitCommit.slice(0, 10)}…` : ""} {data.backup?.gitPushed ? "· push แล้ว" : data.backup?.gitRemote ? "· push ไม่สำเร็จ" : ""}</div></div>
              <div><div className="text-gray-500">ผลทดสอบ</div><div>{data.testResult ?? "—"} {data.registryUpdated ? "· อัปเดตทะเบียนแล้ว" : ""}</div></div>
              <div><div className="text-gray-500">อนุมัติโดย</div><div>{data.approvedById ? formatTime(data.approvedAt) : "—"}</div></div>
              <div><div className="text-gray-500">เริ่ม/สิ้นสุดจริง</div><div>{formatTime(data.executedStart)} → {formatTime(data.executedEnd)}</div></div>
            </div>

            <ChangeActions
              change={data}
              backups={backups?.data?.data ?? []}
              canWrite={permissions.includes("change.write")}
              canApprove={permissions.includes("change.approve")}
              canConfigWrite={permissions.includes("config.write")}
              currentUserId={me.data?.user.id ?? ""}
            />
          </>
        )}
      </main>
    </div>
  );
}
