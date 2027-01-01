"use client";

import { useState, type ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";

// Form pieces shared by the Offers and Unlock pages screens.

export const field =
  "w-full rounded-md border border-input bg-input/30 px-3 py-2 text-base font-normal text-foreground outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm";
export const primary = buttonVariants({ className: "font-semibold" });
export const quiet = buttonVariants({ variant: "outline" });
export const danger = buttonVariants({ variant: "ghost", className: "text-destructive hover:bg-destructive/10 hover:text-destructive" });

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[0.8125rem] font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-pretty text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-5 rounded-2xl bg-card p-5 ring-1 ring-foreground/[0.08] md:p-6">
      <div>
        <h2 className="text-[0.9375rem] font-semibold tracking-tight">{title}</h2>
        {hint && <p className="mt-1 text-[0.8125rem] leading-5 text-muted-foreground">{hint}</p>}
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
        <label className={`${quiet} cursor-pointer focus-within:ring-[3px] focus-within:ring-ring/50`}>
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
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
