"use client";

import { CalendarPlus, Check, Headphones, Loader2, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { canSave, calendarFile, googleCalendar, stage } from "@/lib/events/event";
import { askWatch, saveSpot, type PublicParty } from "@/runtime/fanApi";
import { premiumButton } from "../shared";

// A listening party as a fan sees it: when it is on their own clock, saving a
// spot, then a Watch button once it starts, and the replay after. Drawn by the
// block on a funnel page and by the page their emails open (/e/...).

type Props = {
  id: string;
  party: PublicParty;
  fanKey: string | null;
  known: boolean; // we know who this is (always false in the editor)
  saved: boolean;
  live: boolean; // false in the editor: nothing can be pressed
  preview?: boolean; // the artist trying it: nothing is saved
  link: string; // for their calendar
  onSaved: () => void;
  onJoin: () => void; // somebody we don't know pressed Save my spot
};

const quiet = "inline-flex min-h-11 items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] px-4 text-sm font-medium hover:bg-[color-mix(in_srgb,var(--fb-text)_8%,transparent)]";

function left(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const say = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (d >= 2) return say(d, "day");
  if (d === 1) return h ? `1 day and ${say(h, "hour")}` : "1 day";
  return h ? `${say(h, "hour")}${min % 60 ? ` and ${say(min % 60, "minute")}` : ""}` : say(min, "minute");
}

export function PartyCard({ id, party, fanKey, known, saved, live, preview, link, onSaved, onJoin }: Props) {
  // The clock starts in the browser, so the time is always on the fan's own clock.
  const [now, setNow] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock must start on the client
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const at = party.starts_at ? new Date(party.starts_at) : null;
  const is = now === null ? "soon" : stage(party, now);
  const day = at && now !== null ? new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long" }).format(at) : "";
  const time = at && now !== null ? new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(at) : "";

  const run = async (job: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setError((await job()) ?? "");
    setBusy(false);
  };
  const save = () => {
    if (!live) return;
    if (!known) return onJoin();
    void run(async () => {
      if (!preview && fanKey) {
        const r = await saveSpot(id, fanKey);
        if (!r.ok) return r.error;
      }
      onSaved();
      return null;
    });
  };
  const watch = () => {
    if (!live) return;
    if (!known) return onJoin();
    void run(async () => {
      if (preview || !fanKey) return "Preview: fans go to your stream from here.";
      try {
        const { url } = await askWatch(id, fanKey);
        if (!url) return is === "on" ? "It hasn't quite started. Try again in a minute." : "The replay isn't up yet.";
        window.location.assign(url);
        return null;
      } catch {
        return "No connection. Check your internet and try again.";
      }
    });
  };
  const file = () => {
    const url = URL.createObjectURL(new Blob([calendarFile({ ...party, starts_at: party.starts_at! }, id, link)], { type: "text/calendar" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "listening-party.ics" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const press = (label: string, icon: typeof Play, go: () => void) => {
    const I = icon;
    return (
      <button type="button" disabled={busy} aria-busy={busy} onClick={go} className={`${premiumButton} mt-6`}>
        {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <I className="size-5" aria-hidden />}
        {label}
      </button>
    );
  };

  return (
    <div className="rounded-[calc(var(--fb-radius)+0.75rem)] border border-[color-mix(in_srgb,var(--fb-accent)_35%,transparent)] bg-[var(--fb-surface)] px-6 py-8 text-center text-[var(--fb-text)]">
      <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--fb-accent)_16%,transparent)] text-[var(--fb-accent)]">
        <Headphones className="size-7" strokeWidth={1.6} aria-hidden />
      </span>
      <h2 className="mt-4 text-2xl leading-tight font-bold text-balance [font-family:var(--fb-heading-font)]">{party.title || "Listening party"}</h2>
      {party.closed ? (
        <p className="mt-3 text-[var(--fb-muted)]">This one has been called off. Sorry about that.</p>
      ) : (
        <>
          {at && (
            <p className="mt-3 min-h-14 text-lg font-semibold">
              {day}
              <span className="block text-base font-normal text-[var(--fb-muted)]">{time}{time && " your time"}</span>
            </p>
          )}
          {party.about.trim() && <p className="mt-3 leading-relaxed whitespace-pre-line text-[var(--fb-muted)]">{party.about}</p>}

          {is === "soon" && saved && (
            <div role="status" className="mt-6">
              <p className="inline-flex items-center gap-2 text-lg font-semibold">
                <Check className="size-5 text-[var(--fb-accent)]" strokeWidth={3} aria-hidden /> Your spot is saved
              </p>
              {at && now !== null && <p className="mt-1 text-sm text-[var(--fb-muted)]">Starts in {left(at.getTime() - now)}.{at.getTime() - now > 3_600_000 && " You'll get a reminder by email."}</p>}
              {at && live && (
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <a href={googleCalendar({ ...party, starts_at: party.starts_at! }, link)} target="_blank" rel="noopener" className={quiet}>
                    <CalendarPlus className="size-4" aria-hidden /> Google Calendar
                  </a>
                  <button type="button" onClick={file} className={quiet}>
                    <CalendarPlus className="size-4" aria-hidden /> Apple or Outlook
                  </button>
                </div>
              )}
            </div>
          )}
          {is === "soon" && !saved && press("Save my spot", Check, save)}
          {is === "on" && (
            <>
              <p className="mt-5 font-semibold text-[var(--fb-accent)]">{at && now !== null && now < at.getTime() ? "Doors are open" : "It's on now"}</p>
              {press("Join in", Play, watch)}
            </>
          )}
          {is === "over" && (party.replay ? press("Watch the replay", Play, watch) : <p className="mt-5 text-[var(--fb-muted)]">This one has finished. Thanks to everyone who came.</p>)}
          {is === "soon" && !saved && now !== null && !canSave(party, now) && <p className="mt-3 text-sm text-[var(--fb-muted)]">The date isn&apos;t set yet.</p>}
        </>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-[var(--fb-radius)] bg-[rgb(248_113_113/0.14)] px-3 py-2 text-sm font-medium">
          {error}
        </p>
      )}
      {preview && <p className="mt-4 text-xs text-[var(--fb-muted)]">Preview: nothing is saved.</p>}
    </div>
  );
}
