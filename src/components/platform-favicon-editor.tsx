"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MAX_PLATFORM_FAVICON_BYTES, PLATFORM_FAVICON_TYPES, platformFaviconUrl } from "@/lib/branding";
import styles from "./platform-logo.module.css";

export function PlatformFaviconEditor({ version: initialVersion }: { version: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState(initialVersion);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function selectFile(next: File | null) {
    setMessage(""); setError(false); setPreview(null); setFile(null);
    if (!next) return;
    if (!PLATFORM_FAVICON_TYPES.includes(next.type) || next.size > MAX_PLATFORM_FAVICON_BYTES || !next.size) {
      setError(true); setMessage("Choose a PNG, JPEG, or WebP image up to 800 KB.");
      if (input.current) input.current.value = "";
      return;
    }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  async function update(reset = false) {
    if (!reset && !file) return;
    if (reset && !window.confirm("Restore the default Review Matters favicon?")) return;
    setPending(true); setMessage(""); setError(false);
    try {
      const response = await fetch("/api/platform-favicon", {
        method: reset ? "DELETE" : "POST",
        ...(!reset && file ? { body: file, headers: { "Content-Type": file.type } } : {}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The favicon could not be updated.");
      setVersion(result.version); setFile(null); setPreview(null);
      if (input.current) input.current.value = "";
      setMessage(result.message);
      router.refresh();
    } catch (err) {
      setError(true); setMessage(err instanceof Error ? err.message : "The favicon could not be updated.");
    } finally { setPending(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update();
  }

  const current = platformFaviconUrl(version);
  return <form className={styles.editor} onSubmit={submit} aria-busy={pending}>
    <p className={styles.help}>Upload the small site icon shown in browser tabs and bookmarks. A square, transparent PNG works best; the image is centered inside a 128×128 icon without cropping.</p>
    <div className={styles.previews}>
      <div className={styles.preview}><span>Current favicon · light background</span><div className={`${styles.previewContent} ${styles.faviconPreview}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- database-backed favicon preview */}
        <img key={current} src={current} alt="Current platform favicon" width={64} height={64} />
      </div></div>
      <div className={`${styles.preview} ${styles.previewDark}`}><span>Current favicon · dark background</span><div className={`${styles.previewContent} ${styles.faviconPreview}`}><div className={styles.browserTab}>
        {/* eslint-disable-next-line @next/next/no-img-element -- database-backed favicon preview */}
        <img src={current} alt="" width={20} height={20} /><span>Review Matters</span>
      </div></div></div>
    </div>
    <label className="field"><span>Choose platform favicon</span>
      <input ref={input} type="file" accept={PLATFORM_FAVICON_TYPES.join(",")} disabled={pending} aria-describedby="platform-favicon-help" onChange={e => selectFile(e.target.files?.[0] ?? null)} />
      <small id="platform-favicon-help">PNG, JPEG, or WebP. Maximum 800 KB. Saved as a transparent 128×128 PNG.</small>
    </label>
    {file && preview && <div className={styles.selected}>
      <p>Selected: {file.name}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
      <img className={styles.faviconFile} src={preview} alt="Selected platform favicon preview" />
      <p>Not saved yet. Select Save favicon to apply this image.</p>
    </div>}
    <div className={styles.actions}>
      <button className="button primary" type="submit" disabled={pending || !file}>{pending ? "Saving…" : "Save favicon"}</button>
      <button className="button secondary" type="button" disabled={pending || !version} onClick={() => void update(true)}>Restore default favicon</button>
    </div>
    {message && <p role={error ? "alert" : "status"} className={`notice ${error ? "error" : "success"}`}>{message}</p>}
  </form>;
}
