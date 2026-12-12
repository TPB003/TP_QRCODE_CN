import { z, type ZodType } from "zod";
import type { ApiErrorBody, ApiSuccess } from "@shared/contracts/api";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "";
const apiErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
  }),
});

function isApiSuccess(body: unknown): body is ApiSuccess<unknown> {
  return typeof body === "object" && body !== null && "data" in body;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly fieldErrors?: Record<string, string[]>;

  constructor(status: number, body: ApiErrorBody) {
    super(body.error.message);
    this.name = "ApiClientError";
    this.code = body.error.code;
    this.status = status;
    this.fieldErrors = body.error.fieldErrors;
  }
}

function invalidResponse(status: number): ApiClientError {
  return new ApiClientError(status, {
    error: { code: "INVALID_RESPONSE", message: "服务器返回了无效响应" },
  });
}

async function request<T>(path: string, init: RequestInit = {}, schema?: ZodType<T>): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const timeout = init.body instanceof FormData ? 300_000 : init.method === "GET" ? 15_000 : 30_000;
  const signal = AbortSignal.timeout(timeout);
  let response: Response | undefined;
  let body: unknown;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      signal,
      headers,
      credentials: "include",
    });
    body = await response.json();
  } catch (error) {
    if (response && error instanceof SyntaxError) throw invalidResponse(response.status);
    const message = signal.aborted ? "请求超时" : "网络连接失败";
    const hint = init.method === "GET" ? "请检查网络后重试" : "请先确认操作结果再重试";
    throw new ApiClientError(0, {
      error: { code: signal.aborted ? "TIMEOUT" : "NETWORK_ERROR", message: `${message}，${hint}` },
    });
  }
  const parsedError = apiErrorBodySchema.safeParse(body);

  if (parsedError.success) {
    throw new ApiClientError(response.status, parsedError.data);
  }

  if (!response.ok || !isApiSuccess(body)) {
    throw invalidResponse(response.status);
  }

  if (!schema) return body.data as T;
  const result = schema.safeParse(body.data);
  if (!result.success) throw invalidResponse(response.status);
  return result.data;
}

export const apiClient = {
  get: <T>(path: string, schema?: ZodType<T>) => request(path, { method: "GET" }, schema),
  post: <T>(path: string, data?: unknown, schema?: ZodType<T>, options: Pick<RequestInit, "keepalive"> = {}) =>
    request(path, { method: "POST", body: data instanceof FormData ? data : JSON.stringify(data ?? {}), ...options }, schema),
  patch: <T>(path: string, data: unknown, schema?: ZodType<T>) =>
    request(path, { method: "PATCH", body: JSON.stringify(data) }, schema),
  delete: <T>(path: string, schema?: ZodType<T>) => request(path, { method: "DELETE" }, schema),
};
