import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { secureHeaders } from "hono/secure-headers";
import { routePath } from "hono/route";
import type { Bindings } from "@api/bindings";
import { assetRoutes } from "@api/routes/asset-routes";
import { authRoutes } from "@api/routes/auth-routes";
import { projectRoutes } from "@api/routes/project-routes";
import { publicRoutes } from "@api/routes/public-routes";
import { codeRoutes, publicCodeRoutes } from "@api/routes/code-routes";

export const app = new Hono<{ Bindings: Bindings }>();

const apiCors = createMiddleware<{ Bindings: Bindings }>(async (context, next) => {
  const requestOrigin = context.req.header("Origin");
  const allowedOrigin = requestOrigin === context.env.APP_ORIGIN ? requestOrigin : undefined;

  if (context.req.method === "OPTIONS") {
    if (allowedOrigin) {
      context.header("Access-Control-Allow-Origin", allowedOrigin);
      context.header("Access-Control-Allow-Credentials", "true");
    }
    context.header("Access-Control-Allow-Headers", "Content-Type, X-Revision, X-Idempotency-Key, X-Event-Id");
    context.header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    context.header("Access-Control-Max-Age", "86400");
    context.header("Vary", "Origin");
    return context.body(null, 204);
  }

  await next();

  if (allowedOrigin) {
    context.header("Access-Control-Allow-Origin", allowedOrigin);
    context.header("Access-Control-Allow-Credentials", "true");
    context.header("Vary", "Origin");
  }
});

app.use("*", secureHeaders());
app.use("/api/*", apiCors);

app.route("/api/auth", authRoutes);
app.route("/api", codeRoutes);
app.route("/api/public", publicCodeRoutes);
app.route("/api", projectRoutes);
app.route("/api", assetRoutes);
app.route("/api/public", publicRoutes);

app.get("/api/health", async (context) => {
  context.header("Cache-Control", "no-store");
  try {
    // Each subquery touches at most one record, including on a large deployment.
    await context.env.DB.prepare(`
      SELECT EXISTS(SELECT id FROM users),
             EXISTS(SELECT id FROM sessions),
             EXISTS(SELECT id FROM auth_codes),
             EXISTS(SELECT display_name FROM auth_identities),
             EXISTS(SELECT id FROM oauth_states),
             EXISTS(SELECT rate_key FROM rate_limits),
             EXISTS(SELECT id FROM assets),
             EXISTS(SELECT last_published_revision FROM qr_codes),
             EXISTS(SELECT id FROM qr_code_versions),
             EXISTS(SELECT asset_id FROM qr_code_assets),
             EXISTS(SELECT id FROM qr_access_events),
             EXISTS(SELECT code_id FROM analytics_daily_codes),
             EXISTS(SELECT id FROM projects),
             EXISTS(SELECT id FROM project_versions),
             EXISTS(SELECT id FROM entity_codes),
             EXISTS(SELECT id FROM submissions),
             EXISTS(SELECT asset_id FROM submission_assets),
             EXISTS(SELECT project_id FROM analytics_daily)
    `).first();
  } catch {
    console.error("health_database_unavailable");
    return context.json({ data: { status: "unavailable" } }, 503);
  }
  return context.json({
    data: {
      status: "ok",
      environment: context.env.ENVIRONMENT,
      timestamp: new Date().toISOString(),
    },
  });
});

app.notFound((context) => {
  if (context.req.path.startsWith("/s/")) {
    return new Response("<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"UTF-8\"><title>TPQRCODE</title></head><body><div id=\"root\"></div></body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html; charset=UTF-8" },
    });
  }
  return context.json({ error: { code: "NOT_FOUND", message: "请求的资源不存在" } }, 404);
});

app.onError((_error, context) => {
  console.error("api_request_failed", { method: context.req.method, route: routePath(context) });
  return context.json({ error: { code: "INTERNAL_ERROR", message: "服务器暂时无法处理请求" } }, 500);
});
