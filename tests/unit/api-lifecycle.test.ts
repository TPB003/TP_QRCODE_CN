// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { openDatabase } from "../../apps/api/src/runtime";
import { shutdown } from "../../apps/api/src/shutdown";

describe("API lifecycle", () => {
  it("runs migrations with the npm and inline argument forms and does not reapply them", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "tpqr-migration-"));
    try {
      const databasePath = path.join(directory, "migration test.sqlite");
      const args = ["--import", "tsx", "apps/api/src/migrate.ts"];
      const options = { env: { ...process.env, NODE_ENV: "test", ENVIRONMENT: "test" } };
      expect(execFileSync(process.execPath, [...args, "--database", databasePath], options).toString()).toContain("applied");
      expect(execFileSync(process.execPath, [...args, `--database=${databasePath}`], options).toString()).not.toContain("applied");
      const db = openDatabase(databasePath);
      try {
        expect(await db.prepare("SELECT last_published_revision FROM qr_codes").first()).toBeNull();
      } finally {
        db.close();
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 15_000);

  it("stops listening and keeps SQLite open while a handler is pending after disconnect", async () => {
    const server = createServer().listen(0, "127.0.0.1");
    await once(server, "listening");
    const db = openDatabase(":memory:");
    const close = vi.spyOn(db, "close");
    let finish!: (response: Response) => void;
    const handler = new Promise<Response>((resolve) => { finish = resolve; });
    const closed = once(server, "close");
    const stopping = shutdown(server, new Set([handler]), db);
    expect(server.listening).toBe(false);
    await closed;
    expect(await db.prepare("SELECT 1 AS ready").first()).toEqual({ ready: 1 });
    finish(new Response());
    await stopping;
    expect(close).toHaveBeenCalledOnce();
  });

  it("releases the database on a shutdown timeout", async () => {
    const server = createServer().listen(0, "127.0.0.1");
    await once(server, "listening");
    const db = openDatabase(":memory:");
    const close = vi.spyOn(db, "close");
    vi.useFakeTimers();
    try {
      const pending = new Promise<Response>(() => undefined);
      const result = expect(shutdown(server, new Set([pending]), db)).rejects.toThrow("shutdown timeout");
      await vi.advanceTimersByTimeAsync(8_000);
      await result;
      expect(close).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});
