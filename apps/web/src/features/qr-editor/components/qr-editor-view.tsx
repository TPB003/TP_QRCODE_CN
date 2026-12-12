import { useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, CircleAlert, Download, Eye, Info, Loader2, Palette, Save, Send, Upload, X } from "lucide-react";
import QRCodeStyling from "qr-code-styling";
import { useBlocker, useParams, useSearchParams } from "react-router-dom";
import type { ActiveContent, PublicContentResponse, QrRenderConfig } from "@tpqr/domain";
import { buildPublicPayload, DEFAULT_QR_RENDER_CONFIG } from "@tpqr/qr";
import { ProjectShell } from "@client/components/layout/project-shell";
import { ConfirmDialog } from "@client/components/ui/confirm-dialog";
import { api, type CodeSummary } from "@client/lib/api";
import { ApiClientError } from "@client/lib/api-client";
import { ContentEditor } from "@client/features/content-editor/content-editor";
import { CONTENT_LABELS, EMPTY_ASSET_ID, emptyContent } from "@client/features/content-editor/content-editor-model";
import "@client/features/public-content/public-content.css";
import { MediaSample } from "./media-sample";
import { PublicContentFrame } from "@client/features/public-content/public-content-frame";
import calibrationBackdrop from "../../../../../../assets/open/qr-workbench-calibration.png";
import "../qr-editor.css";
import "../qr-editor-overrides.css";

type NoticeKind = "success" | "error" | "info";
type EditorNotice = { kind: NoticeKind; message: string };

function logoUrl(render: QrRenderConfig): string | undefined {
  return render.logoAssetId ? `/api/assets/${encodeURIComponent(render.logoAssetId)}` : undefined;
}

function qrOptions(data: string, render: QrRenderConfig, type: "canvas" | "svg") {
  const image = logoUrl(render);
  return {
    type,
    width: render.size,
    height: render.size,
    data,
    margin: render.margin,
    image,
    imageOptions: {
      saveAsBlob: true,
      hideBackgroundDots: Boolean(image),
      imageSize: image ? Math.min(0.34, Math.max(0.12, (render.logoSize ?? 56) / Math.max(render.size, 1))) : 0.2,
      margin: image ? 6 : 0,
      crossOrigin: "anonymous",
    },
    dotsOptions: { type: render.dotStyle, color: render.foreground },
    cornersSquareOptions: { type: render.cornerSquareStyle, color: render.foreground },
    cornersDotOptions: { type: render.cornerDotStyle, color: render.foreground },
    backgroundOptions: { color: render.background },
    qrOptions: { errorCorrectionLevel: render.errorCorrectionLevel },
  };
}

async function qrBlob(data: string, render: QrRenderConfig, format: "png" | "svg" | "webp" | "jpg"): Promise<Blob> {
  const qr = new QRCodeStyling(qrOptions(data, render, format === "svg" ? "svg" : "canvas"));
  const blob = await qr.getRawData(format === "jpg" ? "jpeg" : format);
  if (!blob) throw new Error("二维码生成失败");
  const output = blob instanceof Blob ? blob : new Blob([blob as BlobPart], { type: format === "svg" ? "image/svg+xml" : `image/${format === "jpg" ? "jpeg" : format}` });
  const frameText = render.showFrame ? render.frameText?.trim() : "";
  if (!frameText) return output;
  const frameHeight = 56;
  if (format === "svg") {
    const svg = new DOMParser().parseFromString(await output.text(), "image/svg+xml").documentElement;
    if (svg.localName !== "svg") throw new Error("二维码 SVG 无法处理");
    const viewBox = svg.getAttribute("viewBox")?.trim().split(/[ ,]+/).map(Number);
    const [x, y, width, height] = viewBox?.length === 4 && viewBox.every(Number.isFinite)
      ? viewBox
      : [0, 0, render.size, render.size];
    svg.setAttribute("viewBox", `${x} ${y} ${width} ${height + frameHeight}`); svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height + frameHeight));
    const footer = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    footer.setAttribute("x", String(x)); footer.setAttribute("y", String(y + height)); footer.setAttribute("width", String(width)); footer.setAttribute("height", String(frameHeight)); footer.setAttribute("fill", "#ffffff");
    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    const fontSize = Math.max(12, Math.min(20, width / 24));
    label.setAttribute("x", String(x + width / 2)); label.setAttribute("y", String(y + height + frameHeight / 2)); label.setAttribute("text-anchor", "middle"); label.setAttribute("dominant-baseline", "middle"); label.setAttribute("font-family", "sans-serif"); label.setAttribute("font-size", String(fontSize)); label.setAttribute("fill", "#0f172a"); label.textContent = frameText;
    if (frameText.length * fontSize > width - 24) { label.setAttribute("textLength", String(width - 24)); label.setAttribute("lengthAdjust", "spacingAndGlyphs"); }
    svg.append(footer, label);
    return new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
  }
  const image = await createImageBitmap(output);
  const imageHeight = image.height;
  const canvas = document.createElement("canvas");
  canvas.width = image.width; canvas.height = imageHeight + frameHeight;
  const context = canvas.getContext("2d");
  if (!context) { image.close(); throw new Error("无法绘制二维码边框文字"); }
  context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0); image.close();
  context.fillStyle = "#0f172a"; context.font = `600 ${Math.max(12, Math.min(20, canvas.width / 24))}px sans-serif`; context.textAlign = "center"; context.textBaseline = "middle";
  context.fillText(frameText, canvas.width / 2, imageHeight + frameHeight / 2, canvas.width - 24);
  const mimeType = `image/${format === "jpg" ? "jpeg" : format}`;
  return new Promise((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error("二维码导出失败")), mimeType));
}
function downloadBlob(blob: Blob, name: string) { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
async function shareOrDownload(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type });
  const mobile = typeof window !== "undefined" && (window.matchMedia("(max-width: 768px)").matches || navigator.maxTouchPoints > 0);
  const canShareFile = mobile && typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare({ files: [file] }));
  if (canShareFile) {
    try { await navigator.share({ files: [file], title: name }); return "shared" as const; }
    catch (error) { if (error instanceof DOMException && error.name === "AbortError") throw error; }
  }
  downloadBlob(blob, name);
  return "downloaded" as const;
}

export function QrEditorView() {
  const { projectId = "" } = useParams();
  const [searchParams] = useSearchParams();
  const requestedType = searchParams.get("type") as ActiveContent["type"] | null;
  return <Editor key={`${projectId}-${requestedType}`} projectId={projectId} requestedType={requestedType} />;
}

function Editor({ projectId, requestedType }: { projectId: string; requestedType: ActiveContent["type"] | null }) {
  const [attempt, setAttempt] = useState(0);
  const [code, setCode] = useState<CodeSummary | null>(null);
  const [content, setContent] = useState<ActiveContent>(emptyContent("text"));
  const [render, setRender] = useState<QrRenderConfig>(DEFAULT_QR_RENDER_CONFIG);
  const [title, setTitle] = useState("");
  const [notice, setNotice] = useState<EditorNotice | null>(null);
  const [action, setAction] = useState<"save" | "publish" | "export" | "asset" | "logo" | null>(null);
  const [format, setFormat] = useState<"png" | "svg" | "webp" | "jpg">("png");
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [publishError, setPublishError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const busy = action !== null;
  const contentDirty = Boolean(code && (title !== code.title || JSON.stringify(content) !== JSON.stringify(code.content)));
  const styleDirty = Boolean(code && JSON.stringify(render) !== JSON.stringify(code.render));
  const dirty = contentDirty || styleDirty;
  const protectDraft = dirty || action === "asset" || action === "logo" || action === "publish";
  const blocker = useBlocker(protectDraft);
  useEffect(() => {
    if (!protectDraft) return;
    const preventExit = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", preventExit);
    return () => window.removeEventListener("beforeunload", preventExit);
  }, [protectDraft]);
  const showNotice = (message: string, kind: NoticeKind = "success") => setNotice({ message, kind });
  useEffect(() => {
    if (!notice || !code) return;
    const timeout = window.setTimeout(() => setNotice(null), notice.kind === "error" ? 3200 : 1800);
    return () => window.clearTimeout(timeout);
  }, [notice, code]);
  useEffect(() => {
    let active = true;
    void api.code(projectId).then((result) => {
      if (!active) return;
      const mediaType = requestedType && ["image", "video", "audio", "file"].includes(requestedType) ? requestedType : null;
      const nextRender = { ...DEFAULT_QR_RENDER_CONFIG, ...result.render };
      setCode({ ...result, render: nextRender });
      setContent(mediaType && result.content.type === "text" && result.revision === 0 && !result.publishedVersionId
        ? emptyContent(mediaType)
        : result.content);
      setRender(nextRender);
      setTitle(result.title);
    }).catch((error) => active && showNotice(error instanceof Error ? error.message : "加载活码失败", "error"));
    return () => { active = false; };
  }, [projectId, requestedType, attempt]);
  const payload = useMemo(() => buildPublicPayload(code?.slug ?? "TPQRDEMO01"), [code?.slug]);
  async function handleUpload(file: File, target: "asset" | "logo") {
    if (!code || busy) return;
    setAction(target);
    setNotice(null);
    try {
      const { id } = await api.uploadCodeAsset(code.id, file);
      if (target === "logo") {
        setRender((current) => ({ ...current, logoAssetId: id, errorCorrectionLevel: "H" }));
        showNotice("中心 Logo 已上传，请保存样式", "info");
      } else {
        setContent((current) => "assetId" in current ? { ...current, assetId: id } : current);
        setFieldErrors((current) => {
          const next = { ...current };
          delete next["content.assetId"];
          delete next.assetId;
          return next;
        });
        showNotice("资源已上传，请保存草稿", "info");
      }
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "上传失败，请重试", "error");
    } finally {
      setAction(null);
    }
  }

  function requestPublish() {
    if ("assetId" in content && content.assetId === EMPTY_ASSET_ID) {
      setFieldErrors({ "content.assetId": [`请先上传${CONTENT_LABELS[content.type]}，再发布二维码`] });
      showNotice("请先选择并上传内容文件", "error");
      return;
    }
    setPublishError("");
    setPublishConfirmOpen(true);
  }

  async function saveDraft(publish: boolean) {
    if (!code || busy) return;
    setAction(publish ? "publish" : "save");
    setFieldErrors({});
    setPublishError("");
    setNotice(null);
    try {
      const saved = dirty ? await api.updateCode(code.id, code.revision, { title, content, render }) : code;
      const next = { ...saved, render: { ...DEFAULT_QR_RENDER_CONFIG, ...saved.render } };
      setCode(next);
      // Preserve edits made while the previous draft was being saved.
      setTitle((current) => current === title ? saved.title : current);
      setContent((current) => current === content ? saved.content : current);
      setRender((current) => current === render ? next.render : current);
      if (!publish) {
        showNotice("草稿已保存");
        return;
      }
      const { version } = await api.publishCode(code.id, saved.revision);
      setCode({ ...next, status: "active", publishedVersionId: version.id, publishedVersion: version.version, lastPublishedRevision: version.revision, updatedAt: version.publishedAt });
      setPublishConfirmOpen(false);
      showNotice(`已发布 V${version.version}，新版本立即生效`);
    } catch (error) {
      if (error instanceof ApiClientError && error.fieldErrors) setFieldErrors(error.fieldErrors);
      const message = error instanceof ApiClientError && error.code === "REVISION_CONFLICT"
        ? "内容已被其他窗口修改，请先备份本地修改，再刷新页面"
        : error instanceof Error ? error.message : "操作失败，请重试";
      if (publish) setPublishError(message);
      else showNotice(message, "error");
    } finally {
      setAction(null);
    }
  }

  async function exportQr() {
    if (!code || busy) return;
    setAction("export");
    try {
      const blob = await qrBlob(payload, render, format);
      const result = await shareOrDownload(blob, `tp-qr-${code.slug}.${format}`);
      showNotice(result === "shared" ? "已打开系统分享" : `已下载 ${format.toUpperCase()} 文件`);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) showNotice(error instanceof Error ? error.message : "下载失败", "error");
    } finally {
      setAction(null);
    }
  }
  const previewData = useMemo<PublicContentResponse | null>(() => {
    if (!code) return null;
    const assetIds = new Set<string>();
    if ("assetId" in content) assetIds.add(content.assetId);
    if (content.type === "video" && content.posterAssetId) assetIds.add(content.posterAssetId);
    if (content.type === "audio" && content.coverAssetId) assetIds.add(content.coverAssetId);
    return {
      code: { id: code.id, slug: code.slug, title, contentType: content.type, version: code.revision, publishedAt: code.updatedAt ?? new Date().toISOString(), content, render },
      assets: [...assetIds].filter((id) => id !== EMPTY_ASSET_ID).map((id) => ({ id, contentType: "application/octet-stream", size: 0, name: null, url: `/api/assets/${encodeURIComponent(id)}` })),
    };
  }, [code, content, render, title]);
  const sampleType = "assetId" in content && content.assetId === EMPTY_ASSET_ID ? content.type : null;
  const sample = sampleType ? <MediaSample type={sampleType} /> : null;
  const isMobileShare = typeof window !== "undefined" && (window.matchMedia("(max-width: 768px)").matches || navigator.maxTouchPoints > 0);
  if (!code) return <ProjectShell>
    <section className="qr-editor-loading" role={notice ? "alert" : "status"}>
      {notice ? <>
        <CircleAlert aria-hidden />
        <p>{notice.message}</p>
        <button type="button" className="button button--primary" onClick={() => { setNotice(null); setAttempt((current) => current + 1); }}>重新加载</button>
      </> : <><Loader2 className="spin" aria-hidden />加载活码…</>}
    </section>
  </ProjectShell>;
  const currentPublished = Boolean(code.publishedVersionId && code.revision === code.lastPublishedRevision);
  const upToDate = currentPublished && !dirty && code.status !== "paused";
  const stateLabel = dirty ? "修改未保存"
    : code.status === "paused" ? "已暂停"
    : currentPublished ? "当前已发布"
    : code.publishedVersionId && code.lastPublishedRevision == null ? "已有发布版本"
    : code.publishedVersionId ? "草稿待发布" : "草稿未发布";
  const liveLabel = code.status === "paused" ? "已暂停扫码"
    : code.publishedVersion != null ? "线上 V" + code.publishedVersion
    : code.publishedVersionId ? "已上线" : "尚未上线";

  function jumpTo(id: string) {
    const target = document.getElementById(id);
    if (!target) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    if (id === "qr-content") {
      const contentPanel = target.querySelector("details");
      if (contentPanel) contentPanel.open = true;
    }
    if (target instanceof HTMLDetailsElement) target.open = true;
    (target instanceof HTMLDetailsElement ? target.querySelector("summary") : target)?.focus({ preventScroll: true });
    if (window.matchMedia("(max-width: 860px)").matches) {
      target.scrollIntoView({ block: "start", behavior });
    } else if (target instanceof HTMLDetailsElement) {
      const controls = target.closest(".tp-editor-controls");
      if (controls) controls.scrollBy({ top: target.getBoundingClientRect().top - controls.getBoundingClientRect().top, behavior });
    } else {
      target.scrollTo({ top: 0, behavior });
    }
  }

  return <ProjectShell><main className="tp-qr-editor" tabIndex={0} style={{ backgroundImage: `linear-gradient(rgba(8, 11, 13, .94), rgba(8, 11, 13, .94)), url(${calibrationBackdrop})` }}>
    <div className="tp-qr-editor__workspace">
    <header className="tp-qr-editor__header"><div><span className="index-label">07 / ACTIVE QR</span><h1>活码工作台</h1><p>内容可更新，二维码保持不变。</p></div></header>
    {Object.keys(fieldErrors).length > 0 ? <div className="tp-field-errors" role="alert"><strong>请检查以下字段：</strong>{Object.entries(fieldErrors).map(([key, messages]) => <span key={key}>{key.replace(/^content\./, "")}：{messages.join("、")}</span>)}</div> : null}
    <nav className="tp-editor-jumps" aria-label="编辑器快捷定位">
      <button type="button" onClick={() => jumpTo("qr-content")}>内容</button>
      <button type="button" onClick={() => jumpTo("qr-style-panel")}>样式</button>
      <button type="button" onClick={() => jumpTo("qr-artwork")}>二维码</button>
      <button type="button" onClick={() => jumpTo("qr-result")}>扫码效果</button>
    </nav>
    <div className="tp-qr-editor__grid">
      <section id="qr-content" className="tp-editor-controls" aria-label="内容和样式设置" tabIndex={0}>
        <label className="tp-title-field">
          <span>项目名称</span>
          <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          {fieldErrors.title?.[0] && <small>{fieldErrors.title[0]}</small>}
        </label>
        <ContentEditor
          value={content}
          onChange={(next) => {
            if (content.type !== next.type) setFieldErrors({});
            setContent(next);
          }}
          onUpload={(file) => handleUpload(file, "asset")}
          uploading={action === "asset"}
          uploadDisabled={busy}
          fieldErrors={fieldErrors}
        />
        <StylePanel
          render={render}
          onChange={setRender}
          onLogoUpload={(file) => handleUpload(file, "logo")}
          onClearLogo={() => setRender((current) => ({ ...current, logoAssetId: null }))}
          uploading={action === "logo"}
          uploadDisabled={busy}
        />
      </section>
      <div className="tp-qr-editor__previews">
        <section id="qr-artwork" className="tp-qr-preview" aria-label="二维码图样预览" tabIndex={0}>
          <header className="tp-editor-preview__header"><span className="index-label">01 / QR CODE</span><h2>二维码图样</h2></header>
          <div className="tp-qr-paper"><QRCodeCanvas data={payload} render={render} /></div>
          {render.showFrame && render.frameText ? <div className="tp-qr-frame-preview" aria-label="边框说明预览"><span>{render.frameText}</span></div> : null}
          <span className={`tp-status ${upToDate ? "tp-status--teal" : ""}`}><i />{liveLabel}</span>
          <code>{payload}</code>
          <div className="tp-download-row">
            <select aria-label="下载格式" value={format} disabled={action === "export"} onChange={(e) => setFormat(e.target.value as typeof format)}>
              <option value="png">PNG</option><option value="svg">SVG</option><option value="webp">WEBP</option><option value="jpg">JPG</option>
            </select>
            <button type="button" className="button button--primary" disabled={busy} aria-busy={action === "export"} onClick={() => void exportQr()}>
              {action === "export" ? <Loader2 className="spin" /> : <Download />}
              {action === "export" ? "生成中…" : isMobileShare ? "分享 / 下载" : "下载"}
            </button>
          </div>
        </section>
        <section id="qr-result" className="tp-scan-preview" aria-label="扫码后页面预览" tabIndex={0}>
          <header className="tp-editor-preview__header"><span className="index-label">02 / {sampleType ? "DEMO" : upToDate ? "LIVE" : "DRAFT"}</span><h2>扫码后页面 · {sampleType ? "模拟样例" : upToDate ? "当前线上版" : "草稿预览"}</h2></header>
          <div className="tp-scan-preview__viewport" tabIndex={0}>{sample ?? (previewData ? <PublicContentFrame data={previewData} editorPreview urlRedirectPreview /> : <p role="status">预览加载中…</p>)}</div>
        </section>
      </div>
    </div>
    <section className="tp-publish-panel" aria-label="发布证明">
      <header className="tp-publish-panel__header">
        <div><span className="index-label">03 / PUBLISH PROOF</span><h2>发布证明</h2></div>
        <span key={stateLabel} aria-live="polite" className={`tp-publish-panel__state ${upToDate ? "is-published" : "is-draft"}`}>{stateLabel}</span>
      </header>
      <dl className="tp-publish-panel__meta">
        <div><dt>已保存修订</dt><dd>{code.revision}</dd></div>
        <div><dt>最近保存</dt><dd>{new Date(code.updatedAt).toLocaleString("zh-CN")}</dd></div>
      </dl>
      <div className="tp-publish-panel__actions">
        <span className="tp-mobile-proof">{stateLabel} · {liveLabel}</span>
        <Dialog.Root>
          <Dialog.Trigger asChild><button type="button" className="button button--secondary"><Eye />预览</button></Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="tp-preview-modal">
              <Dialog.Content className="tp-preview-modal__surface" aria-describedby={undefined}>
                <div className="tp-preview-modal__toolbar">
                  <Dialog.Title>草稿预览</Dialog.Title>
                  <Dialog.Close className="tp-preview-modal__close" aria-label="关闭预览"><X size={20} aria-hidden />关闭预览</Dialog.Close>
                </div>
                {sample ?? (previewData && <PublicContentFrame data={previewData} editorPreview />)}
              </Dialog.Content>
            </Dialog.Overlay>
          </Dialog.Portal>
        </Dialog.Root>
        <button type="button" className="button button--secondary" disabled={busy} aria-busy={action === "save"} onClick={() => void saveDraft(false)}>
          {action === "save" ? <><Loader2 className="spin" />保存中…</> : <><Save />保存草稿</>}
        </button>
        <button type="button" className="button button--teal" disabled={busy || upToDate} aria-busy={action === "publish"} onClick={requestPublish}>
          {upToDate ? <><Check />已发布</> : action === "publish" ? <><Loader2 className="spin" />发布中…</> : <><Send />发布</>}
        </button>
      </div>
    </section>
    <section className="tp-version-track" aria-label="版本轨迹">
      <header><span>版本轨迹</span><span>{code.publishedVersion == null ? "尚未发布" : `V${code.publishedVersion}`}</span></header>
      <div className="tp-version-track__line"><span className="is-done" /><i /><span className={code.publishedVersionId ? "is-published" : ""} /></div>
      <div className="tp-version-track__labels">
        <span>{upToDate ? `已发布 revision ${code.revision}` : `草稿 revision ${code.revision}`}</span>
        <span>预览</span>
        <span>{code.publishedVersion ? `已发布 V${code.publishedVersion}` : "待发布"}</span>
      </div>
    </section>
    </div>
    {notice && <p key={notice.message} className={`tp-toast tp-toast--${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
      {notice.kind === "error" ? <CircleAlert /> : notice.kind === "info" ? <Info /> : <Check />}
      {notice.message}
    </p>}
    <ConfirmDialog
      open={publishConfirmOpen}
      onOpenChange={setPublishConfirmOpen}
      title="确认发布？"
      description={`${dirty ? "将先保存修改，再发布草稿" : `将发布 revision ${code.revision}`} 为 V${(code.publishedVersion ?? 0) + 1}，扫码链接保持不变并立即生效。`}
      confirmLabel="确认发布"
      busy={action === "publish"}
      error={publishError}
      onConfirm={() => void saveDraft(true)}
    />
    <ConfirmDialog
      open={blocker.state === "blocked"}
      onOpenChange={(open) => { if (!open && blocker.state === "blocked") blocker.reset(); }}
      title={styleDirty && !contentDirty ? "样式尚未保存" : "草稿尚未保存"}
      description={styleDirty && !contentDirty ? "离开页面会丢失当前样式修改。建议先保存草稿，仍要离开吗？" : "离开页面会丢失未保存的修改，仍要离开吗？"}
      confirmLabel="继续离开"
      onConfirm={() => { if (blocker.state === "blocked") blocker.proceed(); }}
    />
  </main></ProjectShell>;
}

const DOT_STYLE_OPTIONS: Array<{ value: QrRenderConfig["dotStyle"]; label: string }> = [
  { value: "rounded", label: "圆润" },
  { value: "square", label: "方块" },
  { value: "dots", label: "圆点" },
  { value: "classy", label: "经典" },
  { value: "classy-rounded", label: "经典圆角" },
  { value: "extra-rounded", label: "超圆角" },
];
const CORNER_STYLE_OPTIONS: Array<{ value: QrRenderConfig["cornerSquareStyle"]; label: string }> = [
  { value: "extra-rounded", label: "超圆角" },
  { value: "square", label: "方角" },
  { value: "dot", label: "圆点" },
];

function StylePanel({ render, onChange, onLogoUpload, onClearLogo, uploading, uploadDisabled }: {
  render: QrRenderConfig;
  onChange: (next: QrRenderConfig) => void;
  onLogoUpload: (file: File) => Promise<void>;
  onClearLogo: () => void;
  uploading: boolean;
  uploadDisabled: boolean;
}) {
  const update = <K extends keyof QrRenderConfig>(key: K, value: QrRenderConfig[K]) => onChange({ ...render, [key]: value });
  const setColor = (key: "foreground" | "background", value: string) => { if (/^#[0-9a-f]{6}$/i.test(value)) update(key, value.toUpperCase()); };
  return <details className="tp-style-panel" id="qr-style-panel" aria-label="二维码样式设置" open>
    <summary className="tp-style-panel__header"><div><span className="index-label">02 / VISUAL PARAMETERS</span><h2>视觉参数</h2></div><Palette size={20} aria-hidden="true" /></summary>
    <fieldset className="tp-style-group"><legend>码点</legend><div className="tp-style-options tp-style-options--dots">{DOT_STYLE_OPTIONS.map((option) => <button type="button" key={option.value} className={render.dotStyle === option.value ? "is-selected" : ""} aria-pressed={render.dotStyle === option.value} onClick={() => update("dotStyle", option.value)}><span className={`tp-style-swatch tp-style-swatch--${option.value}`} aria-hidden="true" />{option.label}</button>)}</div></fieldset>
    <fieldset className="tp-style-group"><legend>定位角</legend><div className="tp-style-options">{CORNER_STYLE_OPTIONS.map((option) => <button type="button" key={option.value} className={render.cornerSquareStyle === option.value ? "is-selected" : ""} aria-pressed={render.cornerSquareStyle === option.value} onClick={() => onChange({ ...render, cornerSquareStyle: option.value, cornerDotStyle: option.value === "dot" ? "dot" : option.value })}><span className={`tp-corner-swatch tp-corner-swatch--${option.value}`} aria-hidden="true" />{option.label}</button>)}</div></fieldset>
    <div className="tp-style-color-row"><label htmlFor="qr-foreground">前景色</label><div><input id="qr-foreground" aria-label="前景色" type="color" value={render.foreground} onChange={(event) => setColor("foreground", event.target.value)} /><input className="tp-color-hex" aria-label="前景色 Hex" value={render.foreground} maxLength={7} onChange={(event) => setColor("foreground", event.target.value)} /></div></div>
    <div className="tp-style-color-row"><label htmlFor="qr-background">背景色</label><div><input id="qr-background" aria-label="背景色" type="color" value={render.background} onChange={(event) => setColor("background", event.target.value)} /><input className="tp-color-hex" aria-label="背景色 Hex" value={render.background} maxLength={7} onChange={(event) => setColor("background", event.target.value)} /></div></div>
    <fieldset className="tp-style-group tp-style-group--logo"><legend>中心 Logo</legend><div className="tp-style-logo-row"><span className={`tp-style-state ${render.logoAssetId ? "is-active" : ""}`}>{render.logoAssetId ? "已启用" : "未添加"}</span><label className="tp-upload-button"><input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploadDisabled} onChange={(event) => { const file = event.target.files?.[0]; event.currentTarget.value = ""; if (file) void onLogoUpload(file); }} /><Upload size={15} />{uploading ? "上传中…" : render.logoAssetId ? "更换 Logo" : "上传 Logo"}</label></div>{render.logoAssetId ? <div className="tp-logo-controls"><label htmlFor="qr-logo-size">Logo 大小 <span className="tp-range-value">{render.logoSize ?? 56}px</span></label><input id="qr-logo-size" aria-label="Logo 大小" type="range" min="32" max="128" step="4" value={render.logoSize ?? 56} onChange={(event) => update("logoSize", Number(event.target.value))} /><button type="button" className="tp-text-button" disabled={uploading} onClick={onClearLogo}>移除 Logo</button></div> : <p className="tp-style-help">建议使用透明 PNG，上传后二维码会自动切换为高纠错级别。</p>}</fieldset>
    <fieldset className="tp-style-group"><legend>边框与说明</legend><label className="tp-style-check"><input type="checkbox" checked={Boolean(render.showFrame)} onChange={(event) => update("showFrame", event.target.checked)} /><span>显示边框说明</span></label><input className="tp-frame-input" aria-label="边框说明文字" disabled={!render.showFrame} maxLength={40} placeholder="例如：扫码打开内容" value={render.frameText ?? ""} onChange={(event) => update("frameText", event.target.value)} /></fieldset>
    <fieldset className="tp-style-group tp-style-group--compact"><label htmlFor="qr-error-correction">纠错级别</label><select id="qr-error-correction" aria-label="纠错级别" value={render.errorCorrectionLevel ?? "M"} onChange={(event) => update("errorCorrectionLevel", event.target.value as QrRenderConfig["errorCorrectionLevel"])}><option value="L">L · 低</option><option value="M">M · 标准</option><option value="Q">Q · 高</option><option value="H">H · 最高（推荐 Logo）</option></select></fieldset>
    <fieldset className="tp-style-group tp-style-group--sliders"><label htmlFor="qr-size">二维码尺寸 <span className="tp-range-value">{render.size}px</span></label><input id="qr-size" aria-label="二维码尺寸" type="range" min="256" max="1024" step="16" value={render.size} onChange={(event) => update("size", Number(event.target.value))} /><label htmlFor="qr-margin">安全边距 <span className="tp-range-value">{render.margin}px</span></label><input id="qr-margin" aria-label="安全边距" type="range" min="0" max="48" step="2" value={render.margin} onChange={(event) => update("margin", Number(event.target.value))} /></fieldset>
  </details>;
}

function QRCodeCanvas({ data, render }: { data: string; render: QrRenderConfig }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url);
  }, [url]);

  useEffect(() => {
    let disposed = false;
    const frame = requestAnimationFrame(async () => {
      let candidate: string | undefined;
      try {
        const qr = new QRCodeStyling(qrOptions(data, render, "canvas"));
        const blob = await qr.getRawData("png");
        if (disposed) return;
        if (!(blob instanceof Blob)) throw new Error("二维码生成失败");
        // Keep the previous QR visible until the next image is fully decoded.
        candidate = URL.createObjectURL(blob);
        const image = new Image();
        image.src = candidate;
        await image.decode();
        if (disposed) {
          URL.revokeObjectURL(candidate);
          return;
        }
        setUrl(candidate);
        setFailed(false);
      } catch {
        if (candidate) URL.revokeObjectURL(candidate);
        if (!disposed) {
          setFailed(true);
          setUrl("");
        }
      }
    });
    return () => { disposed = true; cancelAnimationFrame(frame); };
  }, [data, render]);
  if (failed) return <p role="alert">预览生成失败，请检查样式或 Logo</p>;
  return url ? <img src={url} alt="活码二维码预览" width={render.size} height={render.size} /> : <div className="tp-qr-placeholder" aria-label="二维码生成中" />;
}
