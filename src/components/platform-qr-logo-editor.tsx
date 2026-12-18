"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MAX_PLATFORM_LOGO_BYTES, PLATFORM_LOGO_TYPES, platformQrLogoUrl } from "@/lib/branding";
import styles from "./platform-logo.module.css";

export function PlatformQrLogoEditor({ version: initialVersion }: { version: string | null }) {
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
    if (reset && !window.confirm("Remove the dedicated QR logo? QR codes will use the platform logo instead.")) return;
    setPending(true); setMessage(""); setError(false);
    try {
      const response = await fetch("/api/platform-qr-logo", {
        method: reset ? "DELETE" : "POST",
        ...(!reset && file ? { body: file, headers: { "Content-Type": file.type } } : {}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The QR logo could not be updated.");
      setVersion(result.version); setFile(null); setPreview(null);
      if (input.current) input.current.value = "";
      setMessage(result.message);
      router.refresh();
    } catch (err) {
      setError(true); setMessage(err instanceof Error ? err.message : "The QR logo could not be updated.");
    } finally { setPending(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update();
  }

  const current = platformQrLogoUrl(version);
  return <form className={styles.editor} onSubmit={submit} aria-busy={pending}>
    <h2 style={{ marginBottom: -8 }}>Business QR logo</h2>
    <p className={styles.help}>Upload the logo placed at the center of every business QR code and shown beneath it. A simple, high-contrast mark on a transparent background scans best. Without a dedicated QR logo, QR codes use the platform logo above.</p>
    <div className={styles.previews}>
      <div className={styles.preview}><span>Current QR logo · light background</span><div className={styles.previewContent}>{/* eslint-disable-next-line @next/next/no-img-element -- versioned, database-backed branding */}
        <img key={current} src={current} alt="Current business QR logo" />
      </div></div>
      <div className={`${styles.preview} ${styles.previewDark}`}><span>Current QR logo · dark background</span><div className={styles.previewContent}>{/* eslint-disable-next-line @next/next/no-img-element -- versioned, database-backed branding */}
        <img src={current} alt="" />
      </div></div>
    </div>
    <label className="field"><span>Choose QR logo</span>
      <input ref={input} type="file" accept={PLATFORM_LOGO_TYPES.join(",")} disabled={pending} aria-describedby="platform-qr-logo-help" onChange={e => selectFile(e.target.files?.[0] ?? null)} />
      <small id="platform-qr-logo-help">PNG, JPEG, or WebP. Maximum 2 MB. The image is centered on a white badge inside the QR code without cropping.</small>
    </label>
    {file && preview && <div className={styles.selected}>
      <p>Selected: {file.name}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
      <img src={preview} alt="Selected QR logo preview" />
      <p>Not saved yet. Select Save QR logo to apply this image.</p>
    </div>}
    <div className={styles.actions}>
      <button className="button primary" type="submit" disabled={pending || !file}>{pending ? "Saving…" : "Save QR logo"}</button>
      <button className="button secondary" type="button" disabled={pending || !version} onClick={() => void update(true)}>Use platform logo for QR codes</button>
    </div>
    {message && <p role={error ? "alert" : "status"} className={`notice ${error ? "error" : "success"}`}>{message}</p>}
  </form>;
}
