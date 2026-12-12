import { createBrowserRouter } from "react-router-dom";
import { RequireAuth } from "@client/components/auth/require-auth";
import { RouteError, RouteFallback } from "@client/components/ui/route-fallback";

export const router = createBrowserRouter([
  {
    path: "/",
    ErrorBoundary: RouteError,
    HydrateFallback: RouteFallback,
    lazy: () => import("@client/routes/home-route"),
  },
  {
    path: "/login",
    ErrorBoundary: RouteError,
    HydrateFallback: RouteFallback,
    lazy: () => import("@client/routes/login-route"),
  },
  {
    path: "/app",
    Component: RequireAuth,
    ErrorBoundary: RouteError,
    HydrateFallback: RouteFallback,
    children: [
      { index: true, lazy: () => import("@client/routes/dashboard-route") },
      { path: "projects/:projectId/qr", lazy: () => import("@client/routes/qr-editor-route") },
      { path: "codes/:projectId/qr", lazy: () => import("@client/routes/qr-editor-route") },
      { path: "codes/:projectId/analytics", lazy: () => import("@client/routes/code-analytics-route") },
      { path: "codes/:projectId/versions", lazy: () => import("@client/routes/code-versions-route") },
      { path: "codes/:projectId/settings", lazy: () => import("@client/routes/code-settings-route") },
    ],
  },
  {
    path: "/decoder",
    ErrorBoundary: RouteError,
    HydrateFallback: RouteFallback,
    lazy: () => import("@client/routes/decoder-route"),
  },
  {
    path: "/s/:slug",
    ErrorBoundary: RouteError,
    HydrateFallback: () => null,
    lazy: () => import("@client/routes/public-scan-route"),
  },
  {
    path: "*",
    ErrorBoundary: RouteError,
    HydrateFallback: RouteFallback,
    lazy: () => import("@client/routes/not-found-route"),
  },
]);
