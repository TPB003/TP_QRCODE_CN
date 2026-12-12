// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { assertProductionConfig, checkDeploymentConfig, configuredEnvironment } from "../../apps/api/src/production-config";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

function validProductionEnvironment(): NodeJS.ProcessEnv {
  return {
    ENVIRONMENT: "production",
    APP_ORIGIN: "https://tpqrcode.example",
    PUBLIC_QR_ORIGIN: "https://tpqrcode.example",
    AUTH_OAUTH_CALLBACK_ORIGIN: "https://tpqrcode.example",
    AUTH_DELIVERY_MODE: "resend",
    RESEND_API_KEY: "test-key",
    RESEND_FROM_EMAIL: "qr@example.test",
    SESSION_COOKIE_SECRET: "x".repeat(32),
  };
}

describe("production configuration", () => {
  it("never defaults a production process or a misspelled environment to development", () => {
    expect(configuredEnvironment({})).toBe("development");
    expect(configuredEnvironment({ ENVIRONMENT: "staging" })).toBe("staging");
    expect(() => configuredEnvironment({ ENVIRONMENT: "prod" })).toThrow("invalid ENVIRONMENT");
    expect(() => configuredEnvironment({ NODE_ENV: "production" })).toThrow("ENVIRONMENT=production");
    expect(() => configuredEnvironment({ NODE_ENV: "production", ENVIRONMENT: "development" })).toThrow("ENVIRONMENT=production");
  });

  it.each(["", "https://", "http://example.test", "https:///example.test", "https://example.test/..",
    "https://user:password@example.test", "https://example.test/path", "https://example.test?", "https://example.test#",
    "https://example.test:0", "https://example.test:65536", "https://example.test\\path", "https://exam\nple.test",
  ])("rejects a non-origin URL (%j) for every public origin", (origin) => {
    for (const name of ["APP_ORIGIN", "PUBLIC_QR_ORIGIN", "AUTH_OAUTH_CALLBACK_ORIGIN"]) {
      expect(() => assertProductionConfig({ ...validProductionEnvironment(), [name]: origin })).toThrow(name);
    }
  });

  it("accepts Unicode origins and requires real production auth, storage and deployment settings", () => {
    const valid = validProductionEnvironment();
    expect(() => assertProductionConfig({ ...valid, APP_ORIGIN: "https://示例.test:65535/" })).not.toThrow();
    expect(() => assertProductionConfig({ ...valid, AUTH_DELIVERY_MODE: "dev" })).toThrow("AUTH_DELIVERY_MODE");
    expect(() => assertProductionConfig({ ...valid, AUTH_TEST_CODE: "123456" })).toThrow("AUTH_TEST_CODE");
    expect(() => assertProductionConfig({ ...valid, SESSION_COOKIE_SECRET: "x".repeat(31) })).toThrow("at least 32");
    expect(() => assertProductionConfig({ ...valid, OSS_REGION: "test" })).toThrow("OSS configuration is incomplete");
    expect(() => assertProductionConfig({ ...valid, RESEND_API_KEY: "replace-with-key" })).toThrow("placeholder");
    expect(() => assertProductionConfig({ ...valid, TPQR_DOMAIN: "example.test/path" })).toThrow("TPQR_DOMAIN");
    expect(() => checkDeploymentConfig("ENVIRONMENT=production", "staging")).toThrow("--environment production");
    expect(() => checkDeploymentConfig("ENVIRONMENT=production", "prod")).toThrow("invalid deployment environment");
  });

  it("allows production to start with local storage and still enforces auth settings", () => {
    expect(() => assertProductionConfig(validProductionEnvironment())).not.toThrow();
    expect(() => assertProductionConfig({ ...validProductionEnvironment(), RESEND_API_KEY: " " })).toThrow("RESEND_API_KEY");
    expect(() => assertProductionConfig({ ...validProductionEnvironment(), APP_ORIGIN: "http://tpqrcode.example" })).toThrow("APP_ORIGIN must use HTTPS");
    expect(() => assertProductionConfig({ ...validProductionEnvironment(), ENVIRONMENT: " production ", RESEND_API_KEY: "" })).toThrow("RESEND_API_KEY");
  });

  it("allows blank optional OSS fields and rejects partial OSS values in deployment preflight", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "tpqr-config-"));
    temporaryDirectories.push(directory);
    const configPath = path.join(directory, "production.env");
    const required = [
      "ENVIRONMENT=production",
      "TPQR_DOMAIN=tpqrcode.example",
      "APP_ORIGIN=https://tpqrcode.example",
      "PUBLIC_QR_ORIGIN=https://tpqrcode.example",
      "AUTH_OAUTH_CALLBACK_ORIGIN=https://tpqrcode.example",
      "AUTH_DELIVERY_MODE=resend",
      "RESEND_API_KEY=test-key",
      "RESEND_FROM_EMAIL=qr@example.test",
      `SESSION_COOKIE_SECRET=${"x".repeat(32)}`,
    ];
    const script = "scripts/check-production-config.mjs";
    const cli = ["packages/cli/src/index.mjs", "deploy", "--environment", "production", "--dry-run", "--config", configPath];
    await writeFile(configPath, [...required, "OSS_REGION=", "OSS_BUCKET=", "OSS_ACCESS_KEY_ID=", "OSS_ACCESS_KEY_SECRET="].join("\n"));
    expect(execFileSync(process.execPath, [script, "--config", configPath], { cwd: repositoryRoot, encoding: "utf8" })).toContain("preflight passed");
    expect(spawnSync(process.execPath, cli, { cwd: repositoryRoot, encoding: "utf8" }).stderr).toContain("--confirm-production");
    expect(execFileSync(process.execPath, [...cli, "--confirm-production"], { cwd: repositoryRoot, encoding: "utf8" })).toContain("passed preflight");

    await writeFile(configPath, required.join("\r\n").replace("APP_ORIGIN=https://", "APP_ORIGIN=https://private-data@"));
    for (const args of [[script, "--config", configPath], [...cli, "--confirm-production"]]) {
      const failure = spawnSync(process.execPath, args, { cwd: repositoryRoot, encoding: "utf8" });
      expect(failure.status).toBe(1);
      expect(failure.stderr).toContain("APP_ORIGIN");
      expect(failure.stderr + failure.stdout).not.toContain("private-data");
    }

    await writeFile(configPath, [...required, "OSS_REGION=cn-hangzhou"].join("\n"));
    const partial = spawnSync(process.execPath, [script, "--config", configPath], { cwd: repositoryRoot, encoding: "utf8" });
    expect(partial.status).toBe(1);
    expect(partial.stderr).toContain("OSS configuration is incomplete");
  });
});
