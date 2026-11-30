import net from "node:net";

/** TCP connect probe แบบสั้น (ไม่ส่งข้อมูลใด ๆ) */
export function probeTcp(ip: string, port: number, timeoutMs = 250): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const socket = net.connect({ host: ip, port });
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

export type ScanHit = { ip: string; openPorts: number[] };

/** สแกน hosts × ports แบบจำกัด concurrency */
export async function scanHosts(
  hosts: string[],
  ports: number[],
  options: { concurrency?: number; timeoutMs?: number } = {},
): Promise<ScanHit[]> {
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 20, 50));
  const timeoutMs = options.timeoutMs ?? 250;
  const hits: ScanHit[] = [];
  let index = 0;

  async function worker() {
    while (index < hosts.length) {
      const ip = hosts[index++]!;
      const open: number[] = [];
      for (const port of ports) {
        if (await probeTcp(ip, port, timeoutMs)) open.push(port);
      }
      if (open.length > 0) hits.push({ ip, openPorts: open });
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, hosts.length) }, () => worker()));
  return hits.sort((a, b) => a.ip.localeCompare(b.ip));
}
