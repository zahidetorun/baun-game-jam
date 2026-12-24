"use client";
import { useId, useState } from "react";

type Props = {
  label: string;
  name: string;
  kind: "image" | "video" | "document" | "game";
  accept: string;
  hint: string;
  maxBytes: number;
  current?: React.ReactNode;
  onUploaded?: (id: string) => void;
};

/** Dosyayı form gönderilmeden önce yükler, ilerlemesini gösterir; forma yalnızca dosya kimliği gider. */
export function UploadField({ label, name, kind, accept, hint, maxBytes, current, onUploaded }: Props) {
  const id = useId();
  const [state, setState] = useState<{
    phase: "idle" | "busy" | "done" | "error";
    percent: number;
    text: string;
    fileId: string;
  }>({ phase: "idle", percent: 0, text: "", fileId: "" });
  function start(file: File | undefined) {
    if (!file) return;
    if (file.size > maxBytes)
      return setState({ phase: "error", percent: 0, fileId: "", text: `Dosya çok büyük. ${hint}.` });
    setState({ phase: "busy", percent: 0, text: file.name, fileId: "" });
    const request = new XMLHttpRequest();
    request.open("POST", `/api/dosya?tur=${kind}&ad=${encodeURIComponent(file.name)}`);
    request.upload.onprogress = (e) =>
      e.lengthComputable && setState((s) => ({ ...s, percent: Math.round((e.loaded / e.total) * 100) }));
    const fail = (text: string) => setState({ phase: "error", percent: 0, text, fileId: "" });
    request.onerror = () => fail("Bağlantı kesildi. Dosyayı yeniden seçin.");
    request.onload = () => {
      let body: { id?: string; error?: string } = {};
      try {
        body = JSON.parse(request.responseText);
      } catch {
        /* aşağıda genel ileti */
      }
      if (request.status === 201 && body.id) {
        setState({ phase: "done", percent: 100, text: file.name, fileId: body.id });
        onUploaded?.(body.id);
      } else fail(body.error ?? "Dosya yüklenemedi. Yeniden deneyin.");
    };
    request.send(file);
  }
  return (
    <div>
      <label htmlFor={id} className="block font-semibold mb-1">
        {label}
      </label>
      {current && state.phase !== "done" && <div className="mb-2">{current}</div>}
      <input
        id={id}
        type="file"
        accept={accept}
        className="input"
        aria-describedby={`${id}-h`}
        aria-invalid={state.phase === "error"}
        disabled={state.phase === "busy"}
        onChange={(e) => start(e.target.files?.[0])}
      />
      <input type="hidden" name={name} value={state.fileId} />
      <div id={`${id}-h`} className="mt-1 text-sm" aria-live="polite">
        {state.phase === "busy" ? (
          <>
            <p>Yükleniyor: %{state.percent}</p>
            <progress className="w-full h-2 accent-[var(--brand)]" value={state.percent} max={100} />
          </>
        ) : state.phase === "done" ? (
          <p className="font-semibold text-ok">{state.text} yüklendi. Kaydetmeyi unutmayın.</p>
        ) : state.phase === "error" ? (
          <p className="font-semibold text-danger">{state.text}</p>
        ) : (
          <p className="text-muted">{hint}</p>
        )}
      </div>
    </div>
  );
}
const MB = 1024 * 1024;
type Short = Omit<Props, "kind" | "accept" | "hint" | "maxBytes">;
export const ImageUpload = (p: Short) => (
  <UploadField
    {...p}
    kind="image"
    accept="image/png,image/jpeg,image/webp"
    hint="PNG, JPEG veya WebP, en fazla 10 MB"
    maxBytes={10 * MB}
  />
);
export const VideoUpload = (p: Short) => (
  <UploadField
    {...p}
    kind="video"
    accept="video/mp4,video/webm"
    hint="MP4 veya WebM, en fazla 100 MB"
    maxBytes={100 * MB}
  />
);
export const DocumentUpload = (p: Short) => (
  <UploadField
    {...p}
    kind="document"
    accept=".pdf,.pptx,.docx,.xlsx,.zip,.txt,.md"
    hint="PDF, PPTX, DOCX, XLSX, ZIP, TXT veya MD, en fazla 25 MB"
    maxBytes={25 * MB}
  />
);
export const GameUpload = (p: Short) => (
  <UploadField {...p} kind="game" accept=".zip" hint="ZIP, en fazla 100 MB" maxBytes={100 * MB} />
);
