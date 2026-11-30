import { readFileSync } from "node:fs";
import { app } from "./app.ts";
import { config } from "./config.ts";
import { startScheduler } from "./scheduler.ts";
import { startSyslogListener, startSyslogTcpListener, startSyslogTlsListener } from "./syslog.ts";

console.log(`[api] MCRU-NMS listening on :${config.port} (env=${config.env}, dataOrigins=${config.dataOrigins})`);
startScheduler();

const syslogPort = Number(process.env.SYSLOG_UDP_PORT ?? 0);
if (syslogPort > 0) startSyslogListener(syslogPort, process.env.SYSLOG_HOST ?? "0.0.0.0");

const tcpPort = Number(process.env.SYSLOG_TCP_PORT ?? 0);
if (tcpPort > 0) startSyslogTcpListener(tcpPort, process.env.SYSLOG_HOST ?? "0.0.0.0");

const tlsPort = Number(process.env.SYSLOG_TLS_PORT ?? 0);
const tlsCert = process.env.SYSLOG_TLS_CERT;
const tlsKey = process.env.SYSLOG_TLS_KEY;
if (tlsPort > 0 && tlsCert && tlsKey) {
  try {
    startSyslogTlsListener(tlsPort, process.env.SYSLOG_HOST ?? "0.0.0.0", readFileSync(tlsKey), readFileSync(tlsCert));
  } catch (e) {
    console.error("[syslog] TLS ไม่เริ่ม:", e instanceof Error ? e.message : e);
  }
}

export default {
  port: config.port,
  fetch: app.fetch,
};
