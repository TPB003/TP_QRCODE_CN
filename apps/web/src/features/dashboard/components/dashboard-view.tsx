import { useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, FileAudio, FileImage, FileText, FileVideo, Globe2, LoaderCircle, Plus, QrCode, Search, Type, UserRound } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { AppShell } from "@client/components/layout/app-shell";
import { QrSpecimen } from "@client/components/ui/qr-specimen";
import { api } from "@client/lib/api";
import { ApiClientError } from "@client/lib/api-client";
import type { CodeSummary } from "@client/lib/api";
import type { AccountAnalyticsSummary, ActiveContent, ActiveContentType } from "@tpqr/domain";
import { emptyContent } from "@client/features/content-editor/content-editor-model";
import "../dashboard.css";
import "../dashboard-overrides.css";

type CodeType = ActiveContentType;
type Filter = "全部" | "已发布" | "草稿" | "已暂停";
type Metric = "scans" | "views" | "clicks" | "downloads" | "plays";

const views = {
  overview: ["工作台", "ACTIVE CODES"],
  codes: ["我的活码", "MY CODES"],
  types: ["内容类型", "CONTENT TYPES"],
  analytics: ["扫码统计", "SCAN DATA"],
};

const dashboardQueryOptions = {
  retry: false,
  networkMode: "always",
  gcTime: 0,
  refetchOnReconnect: false,
} as const;

const metricOptions: Array<{ key: Metric; label: string }> = [
  { key: "scans", label: "扫码" },
  { key: "views", label: "查看" },
  { key: "clicks", label: "点击" },
  { key: "downloads", label: "下载" },
  { key: "plays", label: "播放" },
];

const contentTypeOptions: Array<{ type: CodeType; label: string; icon: typeof FileText }> = [
  { type: "image", label: "图片", icon: FileImage },
  { type: "video", label: "视频", icon: FileVideo },
  { type: "audio", label: "音频", icon: FileAudio },
  { type: "file", label: "文件", icon: FileText },
  { type: "url", label: "网址", icon: Globe2 },
  { type: "contact", label: "名片", icon: UserRound },
  { type: "text", label: "文字", icon: Type },
];

const typeLabels = Object.fromEntries(contentTypeOptions.map(({ type, label }) => [type, label])) as Record<CodeType, string>;

function codeStatusLabel(code: CodeSummary): Filter {
  if (code.status === "paused") return "已暂停";
  return code.publishedVersionId ? "已发布" : "草稿";
}

function trendPoints(values: number[], maximum: number): string {
  if (values.length < 2) return "0,210 560,210";
  return values.map((value, index) => `${(index / (values.length - 1)) * 560},${210 - (value / maximum) * 180}`).join(" ");
}

function initialContent(type: CodeType): ActiveContent {
  if (type === "url") return { type, url: `${window.location.origin}/`, title: "", description: "" };
  if (type === "contact") return { type, firstName: "", lastName: "", organization: "TP QR", title: "", phone: "", email: "", website: "", address: "", note: "" };
  if (type === "text") return { type, title: "", text: "在编辑器中完善这张活码的内容。" };
  // Keep the requested type in the code record; the editor replaces the placeholder asset after upload.
  return { ...emptyContent(type), title: `新的${typeLabels[type]}活码` };
}

export function DashboardView() {
  const [searchParams] = useSearchParams();
  const requestedView = searchParams.get("view");
  const view = requestedView === "analytics" || requestedView === "codes" || requestedView === "types" ? requestedView : "overview";
  const [title, section] = views[view];
  const [filter, setFilter] = useState<Filter>("全部");
  const [search, setSearch] = useState("");
  const [days, setDays] = useState<AccountAnalyticsSummary["days"]>(30);
  const [metric, setMetric] = useState<Metric>("scans");
  const [creating, setCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<unknown>(null);
  const [newName, setNewName] = useState("新建活码");
  const [newType, setNewType] = useState<CodeType>("text");
  const trigger = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useOutletContext<{ user: { id: string } }>();

  const listQuery = useQuery({
    ...dashboardQueryOptions,
    queryKey: ["dashboard", user.id, "codes"],
    queryFn: api.codes,
    enabled: view !== "types",
  });
  const analyticsQuery = useQuery({
    ...dashboardQueryOptions,
    queryKey: ["dashboard", user.id, "analytics", days],
    queryFn: () => api.dashboardAnalytics(days),
    enabled: view !== "types",
  });
  const analytics = analyticsQuery.data;
  const metricLabel = metricOptions.find((item) => item.key === metric)?.label;
  const metricTotals = useMemo(() => new Map(analytics?.byCode.map((code) => [code.codeId, code[metric]])), [analytics, metric]);
  const trend = analytics?.trend.map((point) => point[metric]) ?? [];
  const total = trend.reduce((sum, value) => sum + value, 0);
  const peak = Math.max(0, ...trend);
  const startDate = analytics?.trend[0]?.date;
  const endDate = analytics?.trend.at(-1)?.date;
  const codes = listQuery.data?.items;
  const visibleCodes = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return codes?.filter((code) => (filter === "全部" || filter === codeStatusLabel(code)) && code.title.toLowerCase().includes(keyword)) ?? [];
  }, [codes, filter, search]);
  const hasSearchOrFilter = filter !== "全部" || search.trim().length > 0;

  if ([listQuery.error, analyticsQuery.error, createError].some((error) => error instanceof ApiClientError && error.status === 401)) {
    const next = encodeURIComponent(`${location.pathname}${location.search}${location.hash}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  function openCreate(button: HTMLButtonElement, type: CodeType = "text") {
    trigger.current = button;
    setCreateError(null);
    setNewType(type);
    setCreating(true);
  }

  async function createCode() {
    if (submitting) return;
    setSubmitting(true);
    setCreateError(null);
    try {
      const code = await api.createCode(newName.trim() || "新建活码", initialContent(newType));
      const requestedType = newType === "text" || newType === "url" || newType === "contact" ? "" : `?type=${newType}`;
      await navigate(`/app/codes/${code.id}/qr${requestedType}`);
    } catch (error) {
      setCreateError(error);
      setSubmitting(false);
    }
  }

  const analyticsError = analyticsQuery.isError ? <div className="dashboard-error" role="alert">
    <span>统计数据加载失败</span>
    <button type="button" onClick={() => void analyticsQuery.refetch()}>重试统计</button>
  </div> : null;

  return <AppShell>
    <section className={`dashboard-view dashboard-view--${view}`}>
      <div className="dashboard-view__heading">
        <h1 key={view}><span>{section}</span>{title}</h1>
        <div className="dashboard-view__actions">
          <button type="button" className="button button--primary" onClick={(event) => openCreate(event.currentTarget)}><Plus aria-hidden="true" />新建活码</button>
          <Link className="button button--secondary dashboard-decoder-link" to="/decoder"><QrCode aria-hidden="true" />解码二维码</Link>
        </div>
      </div>

      {view === "types" ? <article className="dashboard-types paper-panel" aria-label="内容类型">
        <header><h2>选择内容类型</h2><span>创建后可在编辑器中继续上传和完善内容</span></header>
        <div className="dashboard-types__grid">
          {contentTypeOptions.map(({ type, label, icon: Icon }) => <button key={type} type="button" onClick={(event) => openCreate(event.currentTarget, type)}>
            <Icon aria-hidden="true" />
            <strong>{label}</strong>
            <small>创建{label}活码</small>
          </button>)}
        </div>
      </article> : <>
        {view !== "codes" && <article className="dashboard-trend paper-panel">
          <header>
            <h2>最近 {days} 天</h2>
            <span aria-live="polite">活码{metricLabel}次数 <strong>{analytics ? total.toLocaleString("zh-CN") : "—"}</strong></span>
          </header>
          <div className="dashboard-trend__controls" role="group" aria-label="统计时间范围">
            {([7, 30, 90] as const).map((item) => <button key={item} type="button" aria-pressed={days === item} onClick={() => setDays(item)}>最近 {item} 天</button>)}
          </div>
          <Tabs.Root value={metric} onValueChange={(value) => setMetric(value as Metric)}>
            <Tabs.List className="dashboard-trend__metrics" aria-label="统计指标">
              {metricOptions.map((item) => <Tabs.Trigger key={item.key} value={item.key}>{item.label}</Tabs.Trigger>)}
            </Tabs.List>
            {metricOptions.map((item) => <Tabs.Content key={item.key} value={item.key}>
              {analyticsError ?? (peak > 0 ? <figure>
                <svg key={days} viewBox="0 0 560 230" preserveAspectRatio="none" role="img" aria-label={`最近 ${days} 天${metricLabel}趋势`}>
                  {[0, 1, 2, 3].map((index) => <line key={index} x1="0" x2="560" y1={index * 65 + 15} y2={index * 65 + 15} />)}
                  <polyline points={trendPoints(trend, peak)} />
                </svg>
                <figcaption>
                  <time dateTime={startDate}>{startDate}</time>
                  <span>单日峰值 {peak.toLocaleString("zh-CN")}</span>
                  <time dateTime={endDate}>{endDate}</time>
                </figcaption>
              </figure> : <p className="dashboard-trend__empty" role="status">{analytics ? "所选时间范围内暂无统计数据" : "正在加载统计数据…"}</p>)}
            </Tabs.Content>)}
          </Tabs.Root>
        </article>}

        {view === "analytics" && <article className="dashboard-analytics paper-panel" aria-label="扫码统计明细">
          <header><h2>按活码统计</h2><span>最近 {days} 天{metricLabel}次数</span></header>
          {listQuery.isError || analyticsQuery.isError ? <p className="dashboard-summary__message">暂时无法显示明细</p>
            : !codes || !analytics ? <p className="dashboard-summary__message">正在加载明细…</p>
            : visibleCodes.length === 0 ? <p className="dashboard-summary__message">{hasSearchOrFilter ? "未找到匹配的活码" : "暂无统计数据"}</p>
            : visibleCodes.map((code) => <div className="dashboard-analytics__row" key={code.id}>
              <span>{code.title}</span><strong>{metricTotals.get(code.id) ?? "—"}</strong><small>次{metricLabel}</small>
            </div>)}
        </article>}

        <div className="dashboard-table paper-panel">
          <div className="dashboard-table__tools">
            <label><Search aria-hidden="true" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索活码" aria-label="搜索活码" /></label>
            <div className="dashboard-filters" role="group" aria-label="活码状态筛选">
              {(["全部", "已发布", "草稿", "已暂停"] as const).map((item) => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}
            </div>
          </div>
          {view === "codes" && analyticsError}
          <div className="dashboard-table__row dashboard-table__head">
            <span>活码</span><span>类型</span><span>状态</span><span>最近更新</span><span>{metricLabel}次数<small>近 {days} 天</small></span>
          </div>
          {listQuery.isError ? <div className="dashboard-error" role="alert">
            <span>活码列表加载失败</span>
            <button type="button" onClick={() => void listQuery.refetch()}>重试列表</button>
          </div> : !codes ? <div className="dashboard-table__empty" role="status">
            <LoaderCircle className="dashboard-spinner" aria-hidden="true" />正在加载活码…
          </div> : visibleCodes.length === 0 ? <div className="dashboard-table__empty">
            {codes.length === 0 && !hasSearchOrFilter ? <>
              <QrCode aria-hidden="true" />
              <strong>还没有活码</strong>
              <p>创建第一张活码后，可在这里编辑内容、发布并查看访问情况。</p>
              <button type="button" className="button button--primary" onClick={(event) => openCreate(event.currentTarget)}>创建第一张活码</button>
            </> : <>
              <strong>暂无符合条件的活码</strong>
              <button type="button" className="button button--primary" onClick={() => { setFilter("全部"); setSearch(""); }}>清除搜索和筛选</button>
            </>}
          </div> : visibleCodes.map((code) => {
            const status = codeStatusLabel(code);
            return <Link className="dashboard-table__row" to={`/app/codes/${code.id}/qr`} key={code.id}>
              <span>
                <QrSpecimen data={`${window.location.origin}/s/${code.slug}`} size={72} background="#fff" />
                <span>{code.title}</span>
                <ArrowRight className="dashboard-table__arrow" aria-hidden="true" />
              </span>
              <span data-label="类型">{typeLabels[code.contentType] ?? "活码"}</span>
              <span data-label="状态"><i className={`project-status project-status--${status}`}>{status}</i></span>
              <time data-label="最近更新" dateTime={code.updatedAt}>{new Date(code.updatedAt).toLocaleString("zh-CN")}</time>
              <strong data-label={`近${days}天${metricLabel}`}>{metricTotals.get(code.id) ?? "—"}</strong>
            </Link>;
          })}
        </div>

        <aside className="recent-submissions paper-panel">
          <h2>最近编辑</h2>
          {codes?.slice(0, 5).map((code, index) => <Link to={`/app/codes/${code.id}/qr`} key={code.id}>
            <span>{String(index + 1).padStart(2, "0")}</span><strong>{code.title}</strong><small>{new Date(code.updatedAt).toLocaleString("zh-CN")}</small><ArrowRight aria-hidden="true" />
          </Link>)}
          {!codes?.length && <p className="dashboard-summary__message">
            {listQuery.isError ? "暂时无法显示最近编辑" : codes ? "创建活码后，最近编辑的内容会显示在这里。" : "正在读取最近编辑…"}
          </p>}
        </aside>
      </>}

      <Dialog.Root open={creating} onOpenChange={(open) => { if (!submitting) setCreating(open); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dashboard-create-overlay" />
          <Dialog.Content className="dashboard-create" onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }}>
            <Dialog.Title className="dashboard-create__title">新建活码</Dialog.Title>
            <Dialog.Description className="dashboard-create__hint">创建后可继续编辑内容并上传文件，发布前仅自己可见。</Dialog.Description>
            <form onSubmit={(event) => { event.preventDefault(); void createCode(); }} aria-busy={submitting}>
              <label>活码名称<input value={newName} maxLength={120} disabled={submitting} onChange={(event) => setNewName(event.target.value)} autoFocus /></label>
              <label>内容类型<select value={newType} disabled={submitting} onChange={(event) => setNewType(event.target.value as CodeType)}>{contentTypeOptions.map(({ type, label }) => <option value={type} key={type}>{label}</option>)}</select></label>
              {createError != null && <p className="dashboard-create__error" role="alert">{createError instanceof ApiClientError ? createError.message : "创建活码失败，请稍后重试"}</p>}
              <div className="dashboard-create__actions">
                <Dialog.Close asChild><button type="button" className="button button--secondary" disabled={submitting}>取消</button></Dialog.Close>
                <button type="submit" className="button button--primary" disabled={submitting} aria-busy={submitting}>
                  {submitting ? <><LoaderCircle className="dashboard-spinner" aria-hidden="true" />创建中…</> : "创建并编辑"}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  </AppShell>;
}
