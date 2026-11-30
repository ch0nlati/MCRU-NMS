import { describe, expect, test } from "bun:test";
import { parseSyslogLine } from "./syslog.ts";

describe("Syslog parser", () => {
  test("sshd Failed password", () => {
    expect(
      parseSyslogLine("Nov 28 03:00:00 host sshd[123]: Failed password for invalid user admin from 203.0.113.5 port 4422 ssh2"),
    ).toEqual({ sourceIp: "203.0.113.5", username: "admin", type: "ssh" });
  });

  test("PAM authentication failure", () => {
    expect(
      parseSyslogLine("Nov 28 03:00:00 host sshd[123]: pam_unix(sshd:auth): authentication failure; logname= uid=0 euid=0 tty=ssh ruser= rhost=198.51.100.9 user=root"),
    ).toEqual({ sourceIp: "198.51.100.9", username: "root", type: "pam" });
  });

  test("generic login failed", () => {
    expect(parseSyslogLine("app[1]: login failed for user bob from 192.0.2.44")).toEqual({ sourceIp: "192.0.2.44", type: "generic" });
  });

  test("Invalid user และ keyboard-interactive", () => {
    expect(parseSyslogLine("sshd[1]: Invalid user oracle from 198.51.100.20")).toEqual({ sourceIp: "198.51.100.20", username: "oracle", type: "ssh" });
    expect(parseSyslogLine("sshd[1]: Failed keyboard-interactive/pam for root from 198.51.100.21 port 22 ssh2")).toEqual({
      sourceIp: "198.51.100.21",
      username: "root",
      type: "ssh",
    });
  });

  test("sudo authentication failure", () => {
    expect(parseSyslogLine("sudo: pam_unix(sudo:auth): authentication failure; logname=admin uid=1000 rhost=198.51.100.30 user=admin")).toEqual({
      sourceIp: "198.51.100.30",
      username: "admin",
      type: "pam",
    });
    expect(parseSyslogLine("sudo: admin : authentication failure; TTY=pts/0 ; PWD=/home/admin ; USER=root ; COMMAND=/bin/ls")).toBeNull();
  });

  test("ไม่ใช่ auth failure → null", () => {
    expect(parseSyslogLine("Nov 28 03:00:00 host CRON[1]: session opened for user root")).toBeNull();
    expect(parseSyslogLine("")).toBeNull();
  });
});
