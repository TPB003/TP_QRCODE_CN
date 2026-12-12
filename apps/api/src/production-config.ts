import { parseEnv } from "node:util";
import type { Bindings } from "./bindings";

export function checkDeploymentConfig(text: string, environment: string): void {
  if (environment !== "production" && environment !== "staging") throw new Error("invalid deployment environment");
  const values = parseEnv(text);
  if (text.includes("replace-with-")) throw new Error("production config still contains replace-with-* placeholders");
  if (environment === "production") {
    if (values.ENVIRONMENT?.trim() !== "production") throw new Error("production requires ENVIRONMENT=production");
    if (!values.TPQR_DOMAIN?.trim()) throw new Error("production TPQR_DOMAIN is required");
    assertProductionConfig(values);
  } else {
    if (values.ENVIRONMENT?.trim() === "production") throw new Error("production config requires --environment production");
    ossConfig(values);
  }
}

export function ossConfig(environment: NodeJS.ProcessEnv) {
  const names = ["OSS_REGION", "OSS_BUCKET", "OSS_ACCESS_KEY_ID", "OSS_ACCESS_KEY_SECRET"] as const;
  const config = Object.fromEntries(names.map((name) => [name, environment[name]?.trim() ?? ""])) as Record<(typeof names)[number], string>;
  const missing = names.filter((name) => !config[name]);
  if (missing.length === names.length) return undefined;
  if (missing.length > 0) throw new Error(`OSS configuration is incomplete; missing: ${missing.join(", ")}`);
  return config;
}

export function assertProductionConfig(environment: NodeJS.ProcessEnv = process.env): void {
  if (configuredEnvironment(environment) !== "production") return;

  const required = ["RESEND_API_KEY", "RESEND_FROM_EMAIL", "SESSION_COOKIE_SECRET"];
  const missing = required.filter((name) => !environment[name]?.trim());
  if (missing.length > 0) throw new Error(`production configuration is missing: ${missing.join(", ")}`);
  if (environment.AUTH_DELIVERY_MODE !== "resend" || environment.AUTH_TEST_CODE?.trim()) {
    throw new Error("production requires AUTH_DELIVERY_MODE=resend and no AUTH_TEST_CODE");
  }

  if (environment.TPQR_DOMAIN !== undefined && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/iu.test(environment.TPQR_DOMAIN.trim())) {
    throw new Error("TPQR_DOMAIN must be a hostname");
  }
  const origins = ["APP_ORIGIN", "PUBLIC_QR_ORIGIN", "AUTH_OAUTH_CALLBACK_ORIGIN"] as const;
  for (const name of origins) {
    const raw = environment[name]?.trim() ?? "";
    const url = URL.parse(raw);
    if (!url || !/^https:\/\/[^\s/\\@?#]+\/?$/u.test(raw) || !url.hostname || url.port === "0") {
      throw new Error(`production ${name} must use HTTPS with a host and no credentials, path, query or fragment`);
    }
  }
  if ((environment.SESSION_COOKIE_SECRET ?? "").trim().length < 32) {
    throw new Error("SESSION_COOKIE_SECRET must contain at least 32 characters");
  }
  for (const [name, value] of Object.entries(environment)) {
    if (/^(?:APP_ORIGIN$|PUBLIC_QR_ORIGIN$|TPQR_DOMAIN$|AUTH_|OSS_|RESEND_|SESSION_COOKIE_SECRET$)/u.test(name) && value?.includes("replace-with-")) {
      throw new Error("production config still contains replace-with-* placeholders");
    }
  }
  ossConfig(environment);
}

export function configuredEnvironment(environment: NodeJS.ProcessEnv): Bindings["ENVIRONMENT"] {
  const name = environment.ENVIRONMENT?.trim() || "development";
  if (environment.NODE_ENV === "production" && name !== "production") {
    throw new Error("production requires ENVIRONMENT=production");
  }
  if (name === "production" || name === "staging" || name === "development" || name === "test") return name;
  throw new Error("invalid ENVIRONMENT");
}
