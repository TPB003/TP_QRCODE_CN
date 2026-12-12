import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { apiClient } from "@client/lib/api-client";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("API client failure handling", () => {
  it.each([401, 502])("preserves HTTP %i without showing gateway HTML", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>gateway</html>", { status })));
    await expect(apiClient.get("/api/auth/me")).rejects.toMatchObject({
      status, code: "INVALID_RESPONSE", message: "服务器返回了无效响应",
    });
  });

  it("does not expose a schema dump for incompatible content", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: {} })));
    await expect(apiClient.get("/api/codes", z.array(z.string()))).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("preserves structured errors and does not repeat a failed write", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ error: { code: "CONFLICT", message: "内容已更新" } }, { status: 409 }))
      .mockRejectedValueOnce(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetch);
    await expect(apiClient.patch("/api/codes/example", {})).rejects.toMatchObject({ code: "CONFLICT", status: 409 });
    await expect(apiClient.post("/api/codes", {})).rejects.toMatchObject({ code: "NETWORK_ERROR", status: 0 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("bounds requests and allows longer uploads", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort());
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("aborted")));
    await expect(apiClient.get("/api/codes")).rejects.toMatchObject({ code: "TIMEOUT" });
    await expect(apiClient.post("/api/codes", {})).rejects.toMatchObject({ code: "TIMEOUT" });
    await expect(apiClient.post("/api/assets", new FormData())).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(timeout.mock.calls).toEqual([[15000], [30000], [300000]]);
  });
});
