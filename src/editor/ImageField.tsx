"use client";

import { ImageUp, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { shrinkImage } from "./shrink";

// Upload a photo (shrunk in the browser first), drop one on the box, or paste a link.
// forEmail: a small square JPEG, which every mail app can show.

const input =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20";

export function ImageField({ label, help, value, onChange, forEmail }: { label: string; help?: string; value: string; onChange: (v: string) => void; forEmail?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    if (!file.type.startsWith("image/")) return setError("Photos only: JPG, PNG, WebP or GIF.");
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", await shrinkImage(file, forEmail));
      const res = await fetch("/api/media", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !json?.url) throw new Error(json?.error ?? "Couldn't upload that photo. Try again.");
      onChange(json.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't upload that photo. Try again.");
    } finally {
      setBusy(false);
      if (picker.current) picker.current.value = "";
    }
  }

  return (
    <div
      className="space-y-1.5"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void upload(f);
      }}
    >
      <span className="block text-xs font-semibold text-zinc-700">{label}</span>
      {value ? (
        <div className={`flex items-center gap-3 rounded-md border p-2 ${over ? "border-blue-500 bg-blue-50" : "border-zinc-200"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- any host the artist picks */}
          <img src={value} alt="" className="size-14 shrink-0 rounded bg-zinc-100 object-cover" />
          <div className="flex flex-1 flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => picker.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-60"
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ImageUp className="size-3.5" aria-hidden />}
              {busy ? "Uploading…" : "Replace"}
            </button>
            <button type="button" disabled={busy} onClick={() => onChange("")} className="rounded-md px-2 py-1.5 text-xs font-medium text-zinc-500 hover:text-red-600">
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => picker.current?.click()}
          className={`flex w-full flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed py-4 text-sm font-semibold transition ${
            over ? "border-blue-500 bg-blue-50 text-blue-700" : "border-zinc-300 text-zinc-700 hover:border-blue-400 hover:text-blue-700"
          } disabled:opacity-60`}
        >
          <span className="inline-flex items-center gap-2">
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImageUp className="size-4" aria-hidden />}
            {busy ? "Uploading…" : "Upload a photo"}
          </span>
          {!busy && <span className="text-xs font-normal text-zinc-500">or drop one here</span>}
        </button>
      )}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      {help && <p className="text-xs leading-snug text-zinc-500">{help}</p>}
      <details>
        <summary className="cursor-pointer text-xs text-zinc-500 hover:text-zinc-800">Or paste a link</summary>
        <input type="url" className={`${input} mt-1.5`} value={value} placeholder="https://..." onChange={(e) => onChange(e.target.value)} />
      </details>
    </div>
  );
}
