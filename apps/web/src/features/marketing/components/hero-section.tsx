import { useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { ArrowDown, ArrowRight, Contact, FileAudio, FileImage, FileText, FileVideo, Globe2, Type } from "lucide-react";
import { Link } from "react-router-dom";
import { QrSpecimen } from "@client/components/ui/qr-specimen";
import { SiteHeader } from "./site-header";

const contentTabs = [
  { id: "text", label: "文字", icon: Type },
  { id: "url", label: "网址", icon: Globe2 },
  { id: "image", label: "图片", icon: FileImage },
  { id: "video", label: "视频", icon: FileVideo },
  { id: "audio", label: "音频", icon: FileAudio },
  { id: "file", label: "文件", icon: FileText },
  { id: "contact", label: "名片", icon: Contact },
] as const;
type ContentType = typeof contentTabs[number]["id"];

const defaultValues = {
  text: "你好，欢迎使用 TP QR！", url: "https://example.com/",
  image: "品牌手册.jpg", video: "产品介绍.mp4", audio: "品牌声音.mp3", file: "产品资料.pdf",
  contact: "TP QR\nhello@example.com",
};

export function HeroSection({ account }: { account?: string }) {
  const [activeType, setActiveType] = useState<ContentType>("text");
  const [values, setValues] = useState(defaultValues);
  const value = values[activeType];
  const isFile = ["image", "video", "audio", "file"].includes(activeType);
  const destination = account ? "/app?view=types" : "/login";
  const warning = !value.trim() ? "输入内容即可预览" :
    new TextEncoder().encode(value).length > 300 ? "内容过长，请缩短到 300 字节以内" : "";

  return (
    <section className="hero-section" id="product">
      <SiteHeader accountLabel={account} />
      <div className="hero-stage">
        <div className="hero-copy">
          <div className="hero-kicker"><i aria-hidden="true" />动态二维码 <span>/ DYNAMIC QR</span></div>
          <h1>一个二维码，<br />内容随时更新<span>。</span></h1>
          <p>先印好二维码，再随时更新图片、网址或文件。<br />每次发布后，扫码就能看到最新内容。</p>
          <div className="hero-actions">
            <div className="login-required-wrap">
              <Link className="button button--primary" to={destination}>免费创建活码 <ArrowRight size={20} /></Link>
              {!account && <small className="login-required-note">需登录后使用</small>}
            </div>
            <a href="#templates">查看七类内容 <ArrowDown size={17} /></a>
          </div>
        </div>
        <div className="hero-sheet">
          <Tabs.Root className="live-generator paper-texture" value={activeType} onValueChange={(id) => setActiveType(id as ContentType)}>
            <div className="live-heading">
              <strong>扫码预览</strong><span><i aria-hidden="true" />本地演示 · 未发布</span>
            </div>
            <Tabs.List className="live-tabs" aria-label="活码内容类型">
              {contentTabs.map(({ id, label, icon: Icon }) => (
                <Tabs.Trigger key={id} value={id}><Icon size={19} aria-hidden="true" />{label}</Tabs.Trigger>
              ))}
            </Tabs.List>
            {contentTabs.map(({ id, label, icon: Icon }) => (
              <Tabs.Content key={id} value={id} className="live-panel">
                {isFile ? (
                  <>
                    <span className="live-prompt">{label}示例</span>
                    <div className="live-file">
                      <Icon size={19} aria-hidden="true" /><strong>{value}</strong>
                      <span>仅演示文件名，发布时上传文件</span>
                    </div>
                  </>
                ) : (
                  <>
                    <label className="live-prompt" htmlFor={`live-${id}`}>试着修改{label}{id === "contact" && "信息"}</label>
                    <textarea id={`live-${id}`} value={value} rows={2} maxLength={500}
                      spellCheck={false}
                      onChange={(event) => setValues({ ...values, [id]: event.target.value })}
                      placeholder={id === "url" ? "https://example.com" : `输入${label}内容`} />
                  </>
                )}
                <div className="live-proof">
                  <span aria-hidden="true">TP QR</span>
                  <div className="live-qr">
                    {warning ? <p role="status">{warning}</p> : <QrSpecimen data={value} background="#fff" size={224} label={`${label}二维码预览`} />}
                  </div>
                  <span aria-hidden="true">PREVIEW</span>
                </div>
              </Tabs.Content>
            ))}
            <div className="live-footer">
              <span>{isFile ? "扫码仅显示文件名" : "扫码显示输入内容"}</span>
              <div className="login-required-wrap">
                <Link to={destination}>开始创建活码 <ArrowRight size={16} /></Link>
                {!account && <small className="login-required-note">需登录后使用</small>}
              </div>
            </div>
          </Tabs.Root>
        </div>
      </div>
    </section>
  );
}
