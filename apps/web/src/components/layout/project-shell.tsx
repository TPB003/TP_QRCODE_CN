import { useEffect, useState, type CSSProperties, type PropsWithChildren } from "react";
import { ArrowLeft, BarChart3, History, LogOut, QrCode, ScanLine, Settings, UserCircle2 } from "lucide-react";
import { Link, NavLink, useOutletContext, useParams } from "react-router-dom";
import { LogoMark } from "@client/components/ui/logo-mark";
import { generatedAssets } from "@client/lib/assets";
import { useLogout } from "@client/components/auth/use-session";
import type { api } from "@client/lib/api";
import "./shell.css";

export function ProjectShell({ children }: PropsWithChildren) {
  const { projectId = "" } = useParams();
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useOutletContext<{ user: Awaited<ReturnType<typeof api.me>> }>();
  const userLabel = user.displayName || user.email;
  const logout = useLogout(() => window.location.assign("/login"));

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const projectNavigation = [
    { to: `/app/codes/${projectId}/qr`, label: "二维码编辑", icon: QrCode },
    { to: `/app/codes/${projectId}/versions`, label: "版本记录", icon: History },
    { to: `/app/codes/${projectId}/analytics`, label: "扫码统计", icon: BarChart3 },
    { to: `/app/codes/${projectId}/settings`, label: "活码设置", icon: Settings },
    { to: "/decoder", label: "解码器", icon: ScanLine },
    { to: "/app", label: "返回工作台", icon: ArrowLeft },
  ];

  return (
    <div
      className="project-shell"
      style={{ "--paper-texture": `url(${generatedAssets.archivalPaperTexture})` } as CSSProperties}
    >
      <header className="project-topbar">
        <Link to="/"><LogoMark inverted compact /></Link>
        <strong>项目工作台</strong>
        <span className="project-topbar__brand">TP QR PAPER WORKBENCH</span>
        <span className="project-topbar__account" aria-label="个人账号"><UserCircle2 aria-hidden="true" />{userLabel}</span>
        <button className="shell-menu-button" type="button" aria-label="打开项目导航" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
          <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
        </button>
      </header>
      {menuOpen ? <button className="shell-drawer-backdrop" type="button" aria-label="关闭导航" onClick={() => setMenuOpen(false)} /> : null}
      <aside className={`project-sidebar ${menuOpen ? "is-open" : ""}`}>
        <nav aria-label="项目导航">
          {projectNavigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={label} to={to} end={label === "返回工作台"} onClick={() => setMenuOpen(false)}><Icon /><span>{label}</span></NavLink>
          ))}
        </nav>
        <div className="shell-account-card" aria-label="个人账号">
          <div className="shell-account-card__identity"><UserCircle2 aria-hidden="true" /><div><strong>个人账号</strong><span>{userLabel}</span></div></div>
          <button className="shell-account-card__logout" type="button" disabled={logout.isPending} onClick={() => logout.mutate()}><LogOut aria-hidden="true" />退出登录</button>
        </div>
      </aside>
      {logout.isError && <p className="tp-toast tp-toast--error" role="alert">退出失败，请重试。</p>}
      <main className="project-shell__content">{children}</main>
    </div>
  );
}
