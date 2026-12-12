import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { Link } from "react-router-dom";
import { LogoMark } from "@client/components/ui/logo-mark";
import { useLogout } from "@client/components/auth/use-session";

export function SiteHeader({ accountLabel }: { accountLabel?: string }) {
  const [open, setOpen] = useState(false);
  const logout = useLogout(() => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  return (
    <header className={`site-header ${open ? "is-open" : ""}`}>
      <Link to="/" aria-label="返回 TP QR 首页">
        <LogoMark inverted />
      </Link>
      <nav className="site-header__nav" aria-label="主导航">
        <a href="#product" onClick={() => setOpen(false)}>产品</a>
        <a href="#templates" onClick={() => setOpen(false)}>七类活码</a>
        <a href="#workflow" onClick={() => setOpen(false)}>工作方式</a>
        <Link className="site-header__decoder" to="/decoder" onClick={() => setOpen(false)}>解码器</Link>
        {accountLabel ? <span className="site-header__account"><Link className="site-header__account-link" to="/app" onClick={() => setOpen(false)} title={accountLabel}>{accountLabel}</Link><button type="button" className="site-header__logout" disabled={logout.isPending} onClick={() => logout.mutate()}>退出</button></span> : <Link className="site-header__login" to="/login" onClick={() => setOpen(false)}>登录</Link>}
        {logout.isError && <span role="alert">退出失败，请重试。</span>}
      </nav>
      <button className="site-header__menu" type="button" aria-label={open ? "关闭导航菜单" : "打开导航菜单"} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {open ? <X size={24} /> : <Menu size={24} />}
      </button>
      {open ? <button className="site-header__backdrop" type="button" aria-label="关闭导航菜单" onClick={() => setOpen(false)} /> : null}
    </header>
  );
}
