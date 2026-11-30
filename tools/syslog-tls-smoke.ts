// C4 smoke — เชื่อม Syslog TLS ด้วย CA และตรวจ certificate
import { readFileSync } from "node:fs";
import { connect } from "node:tls";

const host = process.env.SYSLOG_HOST ?? "127.0.0.1";
const port = Number(process.env.SYSLOG_TLS_PORT ?? 6514);
const ca = readFileSync(process.env.SYSLOG_CA ?? "deploy/certs/ca.crt");
const socket = connect({ host, port, ca: [ca], servername: "localhost", rejectUnauthorized: true });

const timeout = setTimeout(() => {
  console.error("TLS timeout");
  process.exit(1);
}, 5000);

socket.on("secureConnect", () => {
  console.log(JSON.stringify({ authorized: socket.authorized, protocol: socket.getProtocol(), cipher: socket.getCipher()?.name }));
  socket.write("<134>Nov 28 12:00:00 tls-smoke app: Failed password for root from 203.0.113.77 port 22 ssh2\n");
  setTimeout(() => {
    clearTimeout(timeout);
    socket.end();
    process.exit(0);
  }, 300);
});
socket.on("error", (err) => {
  clearTimeout(timeout);
  console.error(err.message);
  process.exit(1);
});
