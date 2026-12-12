import { Navigate, Outlet, useLocation } from "react-router-dom";
import { RouteFallback } from "@client/components/ui/route-fallback";
import { useSession } from "./use-session";

export function RequireAuth() {
  const location = useLocation();
  const session = useSession();
  if (session.isPending) return <RouteFallback message="正在检查登录状态…" />;
  if (session.isError) {
    return <main className="route-fallback" role="alert">
      <strong>暂时无法确认登录状态</strong>
      <p>请检查网络连接后重试。</p>
      <button type="button" className="button button--primary" onClick={() => void session.refetch()}>重试</button>
    </main>;
  }
  if (!session.data) {
    const next = encodeURIComponent(`${location.pathname}${location.search}${location.hash}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return <Outlet context={{ user: session.data }} />;
}
