"use client";

import { ImagePlus } from "lucide-react";
import { useRef, useState } from "react";
import { quiet } from "@/lib/unlocks/ui";

// The offer's picture, as a square: drop one in, or press to choose. The form
// sends its address along with everything else.
export function Picture({ name, defaultValue }: { name: string; defaultValue: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(defaultValue);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File | undefined) {
    setOver(false);
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("That isn't a picture. Try a JPG or PNG.");
    setBusy(true);
    setError("");
    const body = new FormData();
    body.set("file", file);
    const res = await fetch("/api/media", { method: "POST", body }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data?.url) setUrl(data.url);
    else setError(data?.error ?? "That upload didn't work. The file may be too big.");
    setBusy(false);
  }

  return (
    <div>
      <input type="hidden" name={name} value={url} />
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          void upload(e.dataTransfer.files[0]);
        }}
        aria-label={url ? "Change the picture" : "Add a picture"}
        className={`group relative grid aspect-square w-full place-items-center overflow-hidden rounded-3xl border transition-colors ${url ? "border-transparent" : "border-dashed border-foreground/20 hover:border-foreground/45 hover:bg-foreground/[0.03]"} ${over ? "border-foreground/60 bg-foreground/[0.06]" : ""}`}
      >
        {url && (
          // eslint-disable-next-line @next/next/no-img-element -- the artist's own picture, any host
          <img src={url} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />
        )}
        <span className={`relative flex flex-col items-center gap-2 px-6 text-center text-sm ${url ? `rounded-full bg-background/85 px-4 py-2 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ${busy || over ? "" : "opacity-0"}` : ""}`}>
          {!url && <ImagePlus className="size-6 text-muted-foreground" aria-hidden />}
          <span className="font-medium">{busy ? "Uploading…" : over ? "Drop it here" : url ? "Change" : "Add a picture"}</span>
          {!url && !busy && !over && <span className="text-[0.8125rem] text-muted-foreground">Drop it here, or press to choose</span>}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {url && !busy && (
        <button type="button" onClick={() => setUrl("")} className={`${quiet} mt-3`}>
          Take the picture off
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
