import { useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { Check, Loader2, Upload } from "lucide-react";
import type { ActiveContent } from "@tpqr/domain";
import { ConfirmDialog } from "@client/components/ui/confirm-dialog";
import { CONTENT_LABELS, CONTENT_TYPES, EMPTY_ASSET_ID, emptyContent } from "./content-editor-model";
import "./content-editor.css";

type Props = {
  value: ActiveContent;
  onChange: (next: ActiveContent) => void;
  onUpload: (file: File) => Promise<void>;
  uploading: boolean;
  uploadDisabled: boolean;
  fieldErrors: Record<string, string[]>;
};

export function ContentEditor({ value, onChange, onUpload, uploading, uploadDisabled, fieldErrors }: Props) {
  const [pendingType, setPendingType] = useState<ActiveContent["type"] | null>(null);
  const title = CONTENT_LABELS[value.type];
  const set = (key: string, next: unknown) => onChange({ ...value, [key]: next });
  const errorFor = (key: string) => fieldErrors[`content.${key}`]?.[0] ?? fieldErrors[key]?.[0];
  const requestTypeChange = (type: ActiveContent["type"]) => {
    if (type === value.type) return;
    if (Object.entries(emptyContent(value.type)).some(([key, initial]) => {
      const current = (value as unknown as Record<string, unknown>)[key];
      return typeof current === "string" ? current.trim() !== String(initial ?? "").trim() : current !== initial;
    })) setPendingType(type);
    else onChange(emptyContent(type));
  };
  const fieldError = (key: string) => { const message = errorFor(key); return message ? <small className="tp-field-error" role="alert">{message}</small> : null; };
  return <><details className="tp-content-editor" aria-label="活码内容编辑器" open>
    <summary className="tp-content-editor__header">
      <div>
        <span className="tp-content-editor__eyebrow">CONTENT PAYLOAD</span>
        <h2>{title}内容</h2>
      </div>
      <small className="tp-content-editor__hint">修改仅在发布后对扫码者生效。</small>
    </summary>
    <Tabs.Root value={value.type} activationMode="manual" onValueChange={(type) => requestTypeChange(type as ActiveContent["type"])}>
      <Tabs.List className="tp-content-types" aria-label="内容类型" onKeyDown={(event) => {
        // Radix activates on keydown. Prevent Enter from also clicking the dialog's newly focused cancel button.
        if (event.key === "Enter") event.preventDefault();
      }}>
        {CONTENT_TYPES.map((type) => <Tabs.Trigger key={type} value={type} disabled={uploading}>{CONTENT_LABELS[type]}</Tabs.Trigger>)}
      </Tabs.List>
      <Tabs.Content key={value.type} value={value.type} className={`tp-content-fields tp-content-fields--${value.type}`}>
      {"assetId" in value && <label className={`tp-upload-field${value.assetId === EMPTY_ASSET_ID ? " is-empty" : " is-ready"}`} aria-busy={uploading}>
        <span>
          {uploading ? <Loader2 className="spin" aria-hidden /> : value.assetId === EMPTY_ASSET_ID ? <Upload aria-hidden /> : <Check aria-hidden />}
          {value.type === "file" ? "选择文件" : `上传${title}`}
        </span>
        <input type="file" accept={value.type === "image" ? "image/*" : value.type === "video" ? "video/*" : value.type === "audio" ? "audio/*" : undefined} disabled={uploadDisabled}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void onUpload(file);
          }}
        />
        {uploading ? <small role="status">上传中…</small> : value.assetId === EMPTY_ASSET_ID ? <small>发布前请先选择并上传文件</small> : <small role="status">已上传资源：{value.assetId.slice(0, 8)}</small>}
        {fieldError("assetId")}
      </label>}
      {value.type === "image" && <div className="tp-field-group"><label><span>标题（可选）</span><input value={value.title} onChange={(e) => set("title", e.target.value)} />{fieldError("title")}</label><label><span>替代文本（可选）</span><input value={value.alt} onChange={(e) => set("alt", e.target.value)} />{fieldError("alt")}</label></div>}
      {value.type === "video" && <div className="tp-field-group"><label><span>标题（可选）</span><input value={value.title} onChange={(e) => set("title", e.target.value)} />{fieldError("title")}</label><div className="tp-checks"><label className="tp-check"><input type="checkbox" checked={value.autoplay} onChange={(e) => set("autoplay", e.target.checked)} />自动播放（静音）</label><label className="tp-check"><input type="checkbox" checked={value.loop} onChange={(e) => set("loop", e.target.checked)} />循环播放</label></div></div>}
      {value.type === "audio" && <div className="tp-field-group"><label><span>标题（可选）</span><input value={value.title} onChange={(e) => set("title", e.target.value)} />{fieldError("title")}</label><label><span>艺术家（可选）</span><input value={value.artist} onChange={(e) => set("artist", e.target.value)} />{fieldError("artist")}</label></div>}
      {value.type === "file" && <div className="tp-field-group"><label><span>显示标题（可选）</span><input value={value.title} onChange={(e) => set("title", e.target.value)} />{fieldError("title")}</label><label><span>下载文件名</span><input value={value.downloadName} onChange={(e) => set("downloadName", e.target.value)} />{fieldError("downloadName")}</label><label><span>描述（可选）</span><textarea value={value.description} onChange={(e) => set("description", e.target.value)} />{fieldError("description")}</label></div>}
      {value.type === "url" && <div className="tp-field-group"><label><span>安全网址</span><input type="url" value={value.url} onChange={(e) => set("url", e.target.value)} placeholder="https://example.com" />{fieldError("url")}</label><label><span>标题（可选）</span><input value={value.title} onChange={(e) => set("title", e.target.value)} />{fieldError("title")}</label><label><span>描述（可选）</span><textarea value={value.description} onChange={(e) => set("description", e.target.value)} />{fieldError("description")}</label></div>}
      {value.type === "text" && <div className="tp-field-group"><label><span>标题（可选）</span><input value={value.title} onChange={(e) => set("title", e.target.value)} />{fieldError("title")}</label><label><span>正文</span><textarea maxLength={4000} value={value.text} onChange={(e) => set("text", e.target.value)} />{fieldError("text")}</label><small className="tp-character-count">{value.text.length}/4000</small></div>}
      {value.type === "contact" && <div className="tp-contact-grid">{([["firstName", "名"], ["lastName", "姓"], ["organization", "组织"], ["title", "职位"], ["phone", "电话"], ["email", "邮箱"], ["website", "网站"], ["address", "地址"]] as const).map(([key, label]) => <label key={key}><span>{label}</span><input type={key === "email" ? "email" : key === "website" ? "url" : "text"} value={value[key]} onChange={(e) => set(key, e.target.value)} />{fieldError(key)}</label>)}<label><span>备注（可选）</span><textarea value={value.note} onChange={(e) => set("note", e.target.value)} />{fieldError("note")}</label></div>}
      </Tabs.Content>
    </Tabs.Root>
  </details><ConfirmDialog
    open={pendingType !== null}
    onOpenChange={(open) => { if (!open) setPendingType(null); }}
    title="确认切换内容类型？"
    description="切换类型将清空当前已输入的内容，继续吗？"
    confirmLabel="确认切换"
    onConfirm={() => { if (pendingType) onChange(emptyContent(pendingType)); setPendingType(null); }}
  /></>;
}
