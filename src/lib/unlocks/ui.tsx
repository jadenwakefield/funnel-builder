"use client";

import { useState, type ReactNode } from "react";

// Form pieces shared by the Offers and Unlock pages screens.

export const field = "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/20";
export const primary = "rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-60";
export const quiet = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-60";
export const danger = "rounded-md px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-60";

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-lg border border-zinc-200 bg-white p-4">
      <div>
        <h2 className="font-semibold">{title}</h2>
        {hint && <p className="mt-1 text-sm text-zinc-600">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

// A link box with an Upload button beside it (/api/media).
export function FileField({ name, label, hint, accept, defaultValue, onUploaded }: { name: string; label: string; hint?: string; accept: string; defaultValue: string; onUploaded?: () => void }) {
  const [url, setUrl] = useState(defaultValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/media", { method: "POST", body });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) throw new Error(data?.error ?? "That upload didn't work. The file may be too big.");
      setUrl(data.url);
      onUploaded?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That upload didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Field label={label} hint={hint}>
        <input name={name} value={url} onChange={(e) => setUrl(e.target.value)} className={field} placeholder="https://…" autoComplete="off" />
      </Field>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className={`${quiet} cursor-pointer focus-within:ring-2 focus-within:ring-zinc-900/30`}>
          {busy ? "Uploading…" : "Upload a file"}
          <input type="file" accept={accept} className="sr-only" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        {url && accept.startsWith("audio") && <audio src={url} controls preload="none" className="h-9 max-w-full" />}
        {url && accept.startsWith("image") && (
          // eslint-disable-next-line @next/next/no-img-element -- the artist's own picture, any host
          <img src={url} alt="" className="size-12 rounded object-cover" />
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
