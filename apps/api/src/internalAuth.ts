import { createHash, timingSafeEqual } from "node:crypto";
import { config } from "./config.ts";
import { ApiError } from "./errors.ts";

function hash(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** ตรวจ Bearer token ภายในแบบ constant-time */
export function assertInternalToken(request: Request): void {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token || !timingSafeEqual(hash(token), hash(config.internalToken))) {
    throw new ApiError(401, "UNAUTHENTICATED", "โทเคนภายในไม่ถูกต้อง");
  }
}
