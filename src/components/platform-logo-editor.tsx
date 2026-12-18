"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MAX_PLATFORM_LOGO_BYTES, PLATFORM_LOGO_TYPES } from "@/lib/branding";
import { PlatformBrandProvider } from "./platform-brand";
import { Brand } from "./shell";
import styles from "./platform-logo.module.css";

export function PlatformLogoEditor({ version: initialVersion }: { version: string | null }) {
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
    if (!PLATFORM_LOGO_TYPES.includes(next.type) || next.size > MAX_PLATFORM_LOGO_BYTES || !next.size) {
      setError(true); setMessage("Choose a PNG, JPEG, or WebP image up to 2 MB.");
      if (input.current) input.current.value = "";
      return;
    }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  async function update(reset = false) {
    if (!reset && !file) return;
    if (reset && !window.confirm("Restore the default Review Matters logo across the platform?")) return;
    setPending(true); setMessage(""); setError(false);
    try {
      const response = await fetch("/api/platform-logo", {
        method: reset ? "DELETE" : "POST",
        ...(!reset && file ? { body: file, headers: { "Content-Type": file.type } } : {}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The logo could not be updated.");
      setVersion(result.version); setFile(null); setPreview(null);
      if (input.current) input.current.value = "";
      setMessage(result.message);
      router.refresh();
    } catch (err) {
      setError(true); setMessage(err instanceof Error ? err.message : "The logo could not be updated.");
    } finally { setPending(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update();
  }

  return <form className={styles.editor} onSubmit={submit} aria-busy={pending}>
    <p className={styles.help}>Upload your complete platform logo, including any wordmark. It replaces the current logo in the header, footer, and admin panel. A transparent PNG works best on both light and dark backgrounds.</p>
    <PlatformBrandProvider version={version}>
      <div className={styles.previews}>
        <div className={styles.preview}><span>Current logo · light background</span><div className={styles.previewContent}><Brand /></div></div>
        <div className={`${styles.preview} ${styles.previewDark}`}><span>Current logo · dark background</span><div className={styles.previewContent}><Brand /></div></div>
      </div>
    </PlatformBrandProvider>
    <label className="field"><span>Choose platform logo</span>
      <input ref={input} type="file" accept={PLATFORM_LOGO_TYPES.join(",")} disabled={pending} aria-describedby="platform-logo-help" onChange={e => selectFile(e.target.files?.[0] ?? null)} />
      <small id="platform-logo-help">PNG, JPEG, or WebP. Maximum 2 MB. Your image is resized to fit without cropping.</small>
    </label>
    {file && preview && <div className={styles.selected}>
      <p>Selected: {file.name}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
      <img src={preview} alt="Selected platform logo preview" />
      <p>Not saved yet. Select Save logo to apply this image.</p>
    </div>}
    <div className={styles.actions}>
      <button className="button primary" type="submit" disabled={pending || !file}>{pending ? "Saving…" : "Save logo"}</button>
      <button className="button secondary" type="button" disabled={pending || !version} onClick={() => void update(true)}>Restore default logo</button>
    </div>
    {message && <p role={error ? "alert" : "status"} className={`notice ${error ? "error" : "success"}`}>{message}</p>}
  </form>;
}
