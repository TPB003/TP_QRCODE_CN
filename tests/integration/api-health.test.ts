import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../../apps/api/src/app";
import { createBindings } from "../../apps/api/src/runtime";
import { SELF, env } from "./harness";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("API readiness", () => {
  it("reads an empty, migrated database without caching the result", async () => {
    const response = await SELF.fetch("http://local/api/health");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ data: { status: "ok" } });
  });

  it("marks a database with a missing publication table as unavailable", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await env.DB.exec("BEGIN; ALTER TABLE qr_code_versions RENAME TO unavailable_versions");
    try {
      const response = await SELF.fetch("http://local/api/health");
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ data: { status: "unavailable" } });
      expect(log.mock.calls).toEqual([["health_database_unavailable"]]);
    } finally {
      await env.DB.exec("ROLLBACK");
    }
    expect((await SELF.fetch("http://local/api/health")).status).toBe(200);
  });

  it("never logs exception details, query strings or session data for failed requests", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const bindings = createBindings({ databasePath: ":memory:", environment: "production" });
    bindings.DB.close?.();
    vi.spyOn(bindings.DB, "prepare").mockImplementation(() => { throw new Error("private-database-detail"); });
    const health = await app.request("/api/health", {}, bindings);
    expect(health.status).toBe(503);
    expect(await health.text()).not.toContain("private");
    const failed = await app.request("/api/auth/me?private-query", { headers: { Cookie: "tp_session=private-cookie" } }, bindings);
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain("private");
    expect(log.mock.calls).toEqual([
      ["health_database_unavailable"],
      ["api_request_failed", { method: "GET", route: "/api/auth/me" }],
    ]);
  });
});
