import { createSocket } from "node:dgram";
import { createServer } from "node:net";
import { createServer as createTlsServer } from "node:tls";
import { ingestAuthFailures, type AuthFailureEvent } from "./authFailures.ts";

type UdpSocket = {
  on(event: "message", cb: (msg: Buffer) => void): void;
  on(event: "error", cb: (err: Error) => void): void;
  bind(port: number, host: string, cb?: () => void): void;
  close(): void;
};

type ListenerServer = {
  on(event: "error", cb: (err: Error) => void): void;
  listen(port: number, host: string, cb?: () => void): void;
  close(): void;
};

let udpSocket: UdpSocket | null = null;
let tcpServer: ListenerServer | null = null;
let tlsServer: ListenerServer | null = null;
let flushTimer: ReturnType<typeof setInterval> | null = null;
let pending: AuthFailureEvent[] = [];
let udpReceived = 0;
let tcpReceived = 0;
let tlsReceived = 0;
let parsedTotal = 0;
let connections = 0;
let lastError: string | null = null;

/** แปลงบรรทัด syslog ที่พบบ่อย (sshd/PAM/sudo) เป็น auth failure */
export function parseSyslogLine(line: string): AuthFailureEvent | null {
  const ssh = line.match(/Failed (?:password|keyboard-interactive(?:\/\w+)?) for (?:invalid user )?(\S+) from ([\d.]+)/i);
  if (ssh) return { sourceIp: ssh[2]!, username: ssh[1]!, type: "ssh" };
  const invalid = line.match(/Invalid user (\S+) from ([\d.]+)/i);
  if (invalid) return { sourceIp: invalid[2]!, username: invalid[1]!, type: "ssh" };
  const pam = line.match(/authentication failure;.*rhost=([\d.]+)/i);
  if (pam) {
    const user = line.match(/\buser=(\S+)/)?.[1];
    return { sourceIp: pam[1]!, username: user, type: "pam" };
  }
  const sudo = line.match(/sudo:.*authentication failure.*rhost=([\d.]+)/i);
  if (sudo) return { sourceIp: sudo[1]!, type: "sudo" };
  const generic = line.match(/(?:failed login|login failed|invalid user).*?from ([\d.]+)/i);
  if (generic) return { sourceIp: generic[1]!, type: "generic" };
  return null;
}

function ingestLines(text: string) {
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const event = parseSyslogLine(line);
    if (event) pending.push(event);
  }
}

async function flush() {
  if (pending.length === 0) return;
  const batch = pending;
  pending = [];
  try {
    await ingestAuthFailures(batch);
    parsedTotal += batch.length;
  } catch (e) {
    lastError = e instanceof Error ? e.message : String(e);
  }
}

function ensureFlushTimer() {
  if (flushTimer) return;
  flushTimer = setInterval(() => void flush(), 2_000);
  flushTimer.unref?.();
}

export function startSyslogListener(port = 5514, host = "0.0.0.0") {
  if (udpSocket) return;
  udpSocket = createSocket({ type: "udp4", reuseAddr: true }) as unknown as UdpSocket;
  udpSocket.on("message", (msg: Buffer) => {
    udpReceived++;
    ingestLines(msg.toString("utf8"));
  });
  udpSocket.on("error", (err: Error) => {
    lastError = err.message;
    console.error("[syslog] udp error", err.message);
  });
  udpSocket.bind(port, host, () => console.log(`[syslog] UDP listener on ${host}:${port}`));
  ensureFlushTimer();
}

export function startSyslogTcpListener(port = 5515, host = "0.0.0.0") {
  if (tcpServer) return;
  tcpServer = createServer((socket) => {
    connections++;
    let buffer = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      tcpReceived++;
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      ingestLines(lines.join("\n"));
    });
    socket.on("close", () => {
      connections = Math.max(0, connections - 1);
    });
    socket.on("error", (err) => {
      lastError = err.message;
    });
  }) as unknown as ListenerServer;
  tcpServer.on("error", (err: Error) => {
    lastError = err.message;
    console.error("[syslog] tcp error", err.message);
  });
  tcpServer.listen(port, host, () => console.log(`[syslog] TCP listener on ${host}:${port}`));
  ensureFlushTimer();
}

export function startSyslogTlsListener(port: number, host: string, key: Buffer, cert: Buffer) {
  if (tlsServer) return;
  tlsServer = createTlsServer({ key, cert }, (socket) => {
    connections++;
    let buffer = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      tlsReceived++;
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      ingestLines(lines.join("\n"));
    });
    socket.on("close", () => {
      connections = Math.max(0, connections - 1);
    });
    socket.on("error", (err) => {
      lastError = err.message;
    });
  }) as unknown as ListenerServer;
  tlsServer.on("error", (err: Error) => {
    lastError = err.message;
    console.error("[syslog] tls error", err.message);
  });
  tlsServer.listen(port, host, () => console.log(`[syslog] TLS listener on ${host}:${port}`));
  ensureFlushTimer();
}

export async function stopSyslogListener() {
  if (flushTimer) clearInterval(flushTimer);
  flushTimer = null;
  await flush();
  udpSocket?.close();
  udpSocket = null;
  tcpServer?.close();
  tcpServer = null;
  tlsServer?.close();
  tlsServer = null;
  connections = 0;
}

export function syslogStatus() {
  return {
    running: Boolean(udpSocket || tcpServer || tlsServer),
    udp: Boolean(udpSocket),
    tcp: Boolean(tcpServer),
    tls: Boolean(tlsServer),
    received: { udp: udpReceived, tcp: tcpReceived, tls: tlsReceived },
    parsed: parsedTotal,
    pending: pending.length,
    connections,
    lastError,
  };
}
