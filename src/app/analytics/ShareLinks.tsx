"use client";

import { Check, Copy, Download } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { encode } from "uqr";
import { taggedLink } from "@/lib/analytics/report";
import { tidy } from "@/lib/analytics/source";

const PLACES: { label: string; from: string; campaign: string }[] = [
  { label: "Instagram bio", from: "instagram", campaign: "bio" },
  { label: "Instagram story", from: "instagram", campaign: "story" },
  { label: "Instagram DM", from: "dm", campaign: "" },
  { label: "TikTok bio", from: "tiktok", campaign: "bio" },
  { label: "YouTube description", from: "youtube", campaign: "description" },
  { label: "Email", from: "email", campaign: "" },
  { label: "Paid ad", from: "ad", campaign: "" },
  { label: "Poster or merch table", from: "qr", campaign: "" },
];

const QUIET = 4; // the white edge a scanner needs, in squares
const never = () => () => {};

// A link for each place the artist shares, so the stats say which one works,
// and its QR code for posters, merch tables and the screen at a show.
export function ShareLinks({ link, slug }: { link: string; slug: string }) {
  const [place, setPlace] = useState(0);
  const [campaign, setCampaign] = useState(PLACES[0].campaign);
  const [copied, setCopied] = useState(false);
  // On this computer the link has no site in front of it; a QR code needs one.
  const origin = useSyncExternalStore(never, () => location.origin, () => "");
  const url = taggedLink(link.startsWith("/") ? origin + link : link, PLACES[place].from, tidy(campaign, 60));

  const qr = useMemo(() => {
    const { data, size } = encode(url, { ecc: "M", border: QUIET });
    return { size, path: data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("") };
  }, [url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is on screen to copy by hand.
    }
  };

  // Big enough to print on a poster.
  const download = () => {
    const px = Math.ceil(2000 / qr.size) * qr.size;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = px;
    const c = canvas.getContext("2d");
    if (!c) return;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, px, px);
    c.scale(px / qr.size, px / qr.size);
    c.fillStyle = "#000";
    c.fill(new Path2D(qr.path));
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${[slug, PLACES[place].from, tidy(campaign, 60).replace(/\s+/g, "-")].filter(Boolean).join("-")}-qr.png`;
    a.click();
  };

  return (
    <div className="flex flex-col gap-5 sm:flex-row">
      <div className="min-w-0 flex-1 space-y-4">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Where will you share it?</legend>
          <div className="flex flex-wrap gap-2">
            {PLACES.map((p, i) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={i === place}
                onClick={() => {
                  setPlace(i);
                  setCampaign(p.campaign);
                }}
                className={`min-h-9 rounded-full border px-3.5 text-sm ${i === place ? "border-zinc-900 bg-zinc-900 font-medium text-white" : "border-zinc-300 hover:bg-zinc-50"}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block text-sm font-medium">
          Name it (optional)
          <input
            value={campaign}
            onChange={(e) => setCampaign(e.target.value)}
            maxLength={60}
            placeholder="sydney show"
            className="mt-1 block w-full max-w-xs rounded-md border border-zinc-300 px-3 py-2 text-sm font-normal"
          />
          <span className="mt-1 block text-xs font-normal text-zinc-500">Use a new name for each post, ad or show to compare them.</span>
        </label>
        <div className="flex items-center gap-2 rounded-md border border-zinc-300 bg-zinc-50 p-1.5 pl-3">
          <output className="min-w-0 flex-1 text-sm break-all">{url.replace(/^https?:\/\//, "")}</output>
          <button type="button" onClick={copy} className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-md bg-zinc-900 px-3 text-sm font-semibold text-white hover:bg-zinc-700">
            {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-center gap-2">
        <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code for this link" shapeRendering="crispEdges" className="size-40 rounded-md border border-zinc-200 bg-white">
          <path d={qr.path} fill="#000" />
        </svg>
        <button type="button" onClick={download} className="flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100">
          <Download className="size-4" aria-hidden />
          Download QR code
        </button>
      </div>
    </div>
  );
}
