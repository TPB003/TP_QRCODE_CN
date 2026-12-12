export function RouteFallback({ message = "正在加载页面…" }: { message?: string }) {
  return <div className="route-fallback" role="status"><span>{message}</span></div>;
}

export function RouteError() {
  return <main className="route-fallback" role="alert">
    <strong>页面加载失败</strong>
    <p>请检查网络连接，然后重新加载此页。</p>
    <button type="button" className="button button--primary" onClick={() => window.location.reload()}>重新加载</button>
  </main>;
}
