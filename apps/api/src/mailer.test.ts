import { describe, expect, test } from "bun:test";
import { deliverMail, renderEmailHtml } from "./mailer.ts";

type State = { buffer: string; inData: boolean; message: string };

function startSmtpServer() {
  const messages: string[] = [];
  const states = new WeakMap<object, State>();
  const server = Bun.listen({
    hostname: "127.0.0.1",
    port: 0,
    socket: {
      open(socket) {
        states.set(socket, { buffer: "", inData: false, message: "" });
        socket.write("220 test ESMTP\r\n");
      },
      data(socket, chunk) {
        const st = states.get(socket);
        if (!st) return;
        st.buffer += chunk.toString();
        for (;;) {
          if (st.inData) {
            const end = st.buffer.indexOf("\r\n.\r\n");
            if (end < 0) return;
            st.message += st.buffer.slice(0, end);
            messages.push(st.message);
            st.inData = false;
            st.message = "";
            st.buffer = st.buffer.slice(end + 5);
            socket.write("250 OK queued\r\n");
            continue;
          }
          const idx = st.buffer.indexOf("\r\n");
          if (idx < 0) return;
          const line = st.buffer.slice(0, idx);
          st.buffer = st.buffer.slice(idx + 2);
          if (/^EHLO|^HELO/i.test(line)) socket.write("250-test\r\n250 PIPELINING\r\n");
          else if (/^MAIL FROM|^RCPT TO/i.test(line)) socket.write("250 OK\r\n");
          else if (/^DATA/i.test(line)) {
            st.inData = true;
            socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
          } else if (/^QUIT/i.test(line)) {
            socket.write("221 Bye\r\n");
            socket.end();
          } else if (/^RSET|^NOOP/i.test(line)) socket.write("250 OK\r\n");
          else socket.write("250 OK\r\n");
        }
      },
    },
  });
  return { port: server.port, messages, server };
}

describe("Mailer", () => {
  test("ส่ง SMTP จริง (mock server) พร้อม HTML", async () => {
    const smtp = startSmtpServer();
    try {
      const mode = await deliverMail(
        { to: "admin@mcru.local", subject: "ทดสอบอีเมล", text: "บรรทัดแรก\n\nบรรทัดสอง" },
        { mode: "smtp", smtpUrl: `smtp://127.0.0.1:${smtp.port}`, from: "nms@mcru.local" },
      );
      expect(mode).toBe("smtp");
      for (let i = 0; i < 40 && smtp.messages.length === 0; i++) await Bun.sleep(50);
      expect(smtp.messages.length).toBeGreaterThan(0);
      const raw = smtp.messages.join("\n");
      expect(raw).toContain("text/html");
      expect(raw).toContain("admin@mcru.local");
    } finally {
      smtp.server.stop(true);
    }
  });

  test("HTML template escape ข้อความอันตราย", () => {
    const html = renderEmailHtml("หัวข้อ", "hello <script>alert(1)</script>", "https://example.test/x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("https://example.test/x");
  });
});
