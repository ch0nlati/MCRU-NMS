export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public errors?: Array<{ field?: string; message: string }>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function problem(e: ApiError) {
  return {
    type: `https://nms.local/errors/${e.code}`,
    title: e.message,
    status: e.status,
    detail: e.message,
    errors: e.errors ?? [],
  };
}

export function notFound(what: string): never {
  throw new ApiError(404, "NOT_FOUND", `ไม่พบ${what}`);
}

export function forbidden(message = "ไม่มีสิทธิ์ดำเนินการ"): never {
  throw new ApiError(403, "FORBIDDEN", message);
}

export function badRequest(message: string, errors?: Array<{ field?: string; message: string }>): never {
  throw new ApiError(400, "VALIDATION_FAILED", message, errors);
}

export function conflict(message: string): never {
  throw new ApiError(409, "CONFLICT", message);
}

export function unprocessable(message: string): never {
  throw new ApiError(422, "BUSINESS_RULE_VIOLATION", message);
}
