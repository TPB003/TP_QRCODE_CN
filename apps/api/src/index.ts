import { serve } from "@hono/node-server";
import path from "node:path";
import process from "node:process";
import { app } from "@api/app";
import type { Bindings } from "@api/bindings";
import { createOssBucketFromEnv, createBindings } from "./runtime";
import { runMigrations } from "./migrate";
import { assertProductionConfig, configuredEnvironment } from "./production-config";
import { shutdown } from "./shutdown";

function variable(name: string, fallback = ""): string {
  return process.env[name]?.trim() || fallback;
}

const environment = configuredEnvironment(process.env);
assertProductionConfig(process.env);
const databasePath = variable("TPQR_DATABASE_PATH", environment === "production" ? "/data/tpqr/tpqr.sqlite" : path.join(process.cwd(), "tmp/local/tpqr.sqlite"));
const assetPath = variable("TPQR_ASSET_PATH", path.join(path.dirname(databasePath), "assets"));
const appOrigin = new URL(variable("APP_ORIGIN", "http://127.0.0.1:5173")).origin;
const publicQrOrigin = new URL(variable("PUBLIC_QR_ORIGIN", appOrigin)).origin;
const deliveryMode = variable("AUTH_DELIVERY_MODE", "dev") as Bindings["AUTH_DELIVERY_MODE"];

const oss = await createOssBucketFromEnv();
await runMigrations(databasePath);
const bindings = createBindings({
  databasePath,
  assetPath,
  assetBucket: oss,
  environment,
  appOrigin,
  variables: {
    PUBLIC_QR_ORIGIN: publicQrOrigin,
    AUTH_DELIVERY_MODE: deliveryMode,
    AUTH_TEST_CODE: process.env.AUTH_TEST_CODE ?? (environment === "production" ? undefined : "123456"),
    AUTH_ALLOWED_EMAILS: process.env.AUTH_ALLOWED_EMAILS ?? "*",
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
    AUTH_GOOGLE_CLIENT_ID: process.env.AUTH_GOOGLE_CLIENT_ID,
    AUTH_GOOGLE_CLIENT_SECRET: process.env.AUTH_GOOGLE_CLIENT_SECRET,
    AUTH_GITHUB_CLIENT_ID: process.env.AUTH_GITHUB_CLIENT_ID,
    AUTH_GITHUB_CLIENT_SECRET: process.env.AUTH_GITHUB_CLIENT_SECRET,
    AUTH_OAUTH_CALLBACK_ORIGIN: process.env.AUTH_OAUTH_CALLBACK_ORIGIN,
    SESSION_COOKIE_SECRET: process.env.SESSION_COOKIE_SECRET,
  },
});

const port = Number(variable("PORT", "8787"));
const hostname = variable("HOST", "127.0.0.1");
const pending = new Set<Promise<Response>>();
let stopping = false;
const server = serve({
  port,
  hostname,
  fetch(request) {
    if (stopping) return new Response(null, { status: 503 });
    const response = Promise.resolve(app.fetch(request, bindings));
    pending.add(response);
    return response.finally(() => pending.delete(response));
  },
}, (address) => console.log(`TP QR API listening on http://${hostname}:${address.port}`));

async function cleanup(): Promise<void> {
  if (stopping) return;
  stopping = true;
  try {
    await shutdown(server, pending, bindings.DB);
    process.exit(0);
  } catch {
    console.error("api_shutdown_failed");
    process.exit(1);
  }
}
process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
