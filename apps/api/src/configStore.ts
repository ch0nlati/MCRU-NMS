import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { decryptSecret, encryptSecret } from "./crypto.ts";

/** ที่เก็บคอนฟิกแบบ Git (ใช้แทน Oxidized ก่อนเชื่อมของจริง) */
export const CONFIG_REPO_PATH = process.env.CONFIG_REPO_PATH
  ? resolve(process.env.CONFIG_REPO_PATH)
  : resolve(process.cwd(), "var", "config-repo");

function git(args: string[], cwd: string) {
  const proc = Bun.spawnSync({
    cmd: ["git", ...args],
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    code: proc.exitCode,
    stdout: proc.stdout.toString().trim(),
    stderr: proc.stderr.toString().trim(),
  };
}

function safeSegment(value: string, fallback: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "_");
  return cleaned.length > 0 ? cleaned.slice(0, 120) : fallback;
}

/** เขียนคอนฟิกลง Git repo และคืน commit hash (push ไป remote ด้วยหากกำหนด) */
export function captureConfigToGit(
  deviceName: string,
  filename: string,
  content: string,
  remote = "",
  branch = "main",
  options: { retry?: number; delayMs?: number } = {},
): { commit: string; path: string; pushed: boolean | null; remote: string | null; pushError: string | null; pushAttempts: number } {
  mkdirSync(CONFIG_REPO_PATH, { recursive: true });
  if (!existsSync(join(CONFIG_REPO_PATH, ".git"))) {
    const init = git(["init", "-q"], CONFIG_REPO_PATH);
    if (init.code !== 0) throw new Error(`git init ล้มเหลว: ${init.stderr}`);
  }

  const deviceDir = safeSegment(deviceName, "device");
  const file = safeSegment(filename, "config.txt");
  const relativePath = join("devices", deviceDir, `${Date.now()}-${file}`);
  const absolutePath = join(CONFIG_REPO_PATH, relativePath);
  mkdirSync(join(CONFIG_REPO_PATH, "devices", deviceDir), { recursive: true });
  writeFileSync(absolutePath, content, "utf8");

  const add = git(["add", "--", relativePath], CONFIG_REPO_PATH);
  if (add.code !== 0) throw new Error(`git add ล้มเหลว: ${add.stderr}`);

  const commit = git(
    [
      "-c",
      "user.name=MCRU-NMS Config Store",
      "-c",
      "user.email=nms@mcru.local",
      "commit",
      "-m",
      `config: ${deviceName}/${file}`,
    ],
    CONFIG_REPO_PATH,
  );
  if (commit.code !== 0) throw new Error(`git commit ล้มเหลว: ${commit.stderr}`);

  const rev = git(["rev-parse", "HEAD"], CONFIG_REPO_PATH);
  if (rev.code !== 0 || !rev.stdout) throw new Error(`git rev-parse ล้มเหลว: ${rev.stderr}`);

  let pushed: boolean | null = null;
  let pushError: string | null = null;
  let pushAttempts = 0;
  if (remote) {
    const retry = Math.max(0, Math.min(options.retry ?? 0, 5));
    for (let attempt = 0; attempt <= retry; attempt++) {
      pushAttempts++;
      const push = git(["push", remote, `HEAD:refs/heads/${branch}`], CONFIG_REPO_PATH);
      if (push.code === 0) {
        pushed = true;
        break;
      }
      pushError = push.stderr || push.stdout || "git push ล้มเหลว";
      if (attempt < retry) Bun.sleepSync(Math.max(0, options.delayMs ?? 400));
    }
    if (pushed !== true) pushed = false;
  }
  return { commit: rev.stdout, path: relativePath, pushed, remote: remote || null, pushError, pushAttempts };
}

/** push HEAD ของ repo ไป remote (ใช้ retry จาก scheduler) */
export function pushConfigRepo(remote: string, branch = "main"): { ok: boolean; error?: string } {
  if (!remote) return { ok: false, error: "ยังไม่ได้ตั้งค่า CONFIG_GIT_REMOTE" };
  if (!existsSync(join(CONFIG_REPO_PATH, ".git"))) return { ok: false, error: "ยังไม่มี Git repo" };
  const push = git(["push", remote, `HEAD:refs/heads/${branch}`], CONFIG_REPO_PATH);
  return push.code === 0 ? { ok: true } : { ok: false, error: push.stderr || push.stdout };
}

/** เข้ารหัสเนื้อหาคอนฟิกก่อนเก็บใน DB (AES-256-GCM) */
export function sealConfig(content: string): string {
  return `enc:${encryptSecret(content)}`;
}

/** ถอดรหัส — รองรับข้อมูลเก่าที่เป็น plaintext */
export function openConfig(stored: string): string {
  if (stored.startsWith("enc:")) return decryptSecret(stored.slice(4));
  return stored;
}
