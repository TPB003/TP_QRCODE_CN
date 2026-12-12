import { FileText, Play } from "lucide-react";
import { CONTENT_LABELS } from "@client/features/content-editor/content-editor-model";

const examples = {
  image: "山间日出",
  video: "山间日出 · 00:18",
  audio: "清晨的鸟鸣 · 01:26",
  file: "徒步路线指南.pdf",
};

export function MediaSample({ type }: { type: keyof typeof examples }) {
  const label = CONTENT_LABELS[type];
  return <figure className="tp-media-sample" aria-label={label + "模拟样例"}>
    <div className="tp-media-sample__art" aria-hidden="true">
      {type === "file" ? <><FileText size={54} strokeWidth={1.5} /><span>PDF · 2.4 MB</span></>
        : type === "audio" ? <svg viewBox="0 0 240 90" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
          {[6,12,20,9,18,26,38,29,16,8,14,22,14,5,10,26,36,20,12,27,21,7,13,20,31,18,10,7,4].map((h, i) =>
            <path key={i} d={`M${8 + i * 8} ${45 - h}v${2 * h}`} />)}
        </svg> : <>
          <svg viewBox="0 0 320 200" width="100%">
            <path fill="#c2ddff" d="M0 0h320v200H0z"/>
            <circle fill="#fff2bb" cx="219" cy="66" r="34"/>
            <path fill="#789ce5" d="M0 134 72 66l65 56 39-38 74 51 70-62v127H0Z"/>
            <path fill="#2958c7" d="M0 94 120 165 224 100l96 48v52H0Z"/>
            <path fill="#112e76" d="m0 176 89-41 112 45 119-53v73H0Z"/>
          </svg>
          {type === "video" && <Play className="tp-media-sample__play" size={32} fill="white" />}
        </>}
    </div>
    <figcaption>
      <strong>{examples[type]}</strong>
      <span>{label}示例 · 不会发布</span>
      <p>上传{label}后，这里会显示你的{label}。</p>
    </figcaption>
  </figure>;
}
