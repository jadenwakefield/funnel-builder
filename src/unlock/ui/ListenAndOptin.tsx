"use client";

import * as RadioGroup from "@radix-ui/react-radio-group";
import { useEffect, useRef, useState } from "react";
import type { PublicPage } from "../config";
import { consentText, listenCopy } from "../copy";
import { ListenTracker } from "../listen";
import { btn, Card, input, Notice, Title } from "./parts";
import { TrackOnce, track } from "./Pixel";

// Steps 1 and 2 on one page: the snippet must play for listenSeconds before
// the email form opens. Listening is remembered for the visit, so a refresh
// doesn't make the fan listen again.

export function ListenAndOptin({ pub }: { pub: PublicPage }) {
  const KEY = `unlock:listened:${pub.slug}`;
  const copy = listenCopy({ artist: pub.artist, seconds: pub.listenSeconds, gift: pub.giftName, item: pub.item?.name ?? null });
  const audio = useRef<HTMLAudioElement>(null);
  const tracker = useRef(new ListenTracker(pub.listenSeconds));
  const [listened, setListened] = useState(0);
  const [unlocked, setUnlocked] = useState(false);
  const [email, setEmail] = useState("");
  const [segment, setSegment] = useState<"listener" | "artist" | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (sessionStorage.getItem(KEY) === "1") setUnlocked(true); // eslint-disable-line react-hooks/set-state-in-effect -- read once after mount
  }, [KEY]);

  const unlock = () => {
    setUnlocked(true);
    sessionStorage.setItem(KEY, "1");
  };

  const onTime = () => {
    const a = audio.current;
    if (!a) return;
    tracker.current.update(a.currentTime);
    setListened(Math.min(tracker.current.listened, pub.listenSeconds));
    if (tracker.current.done && !unlocked) unlock();
  };
  const onEnded = () => {
    const a = audio.current;
    if (!a) return;
    tracker.current.ended(a.duration);
    if (tracker.current.done && !unlocked) unlock();
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!segment) return setError("Pick listener or artist.");
    setBusy(true);
    setError("");
    const company = String(new FormData(e.currentTarget).get("company") ?? "");
    try {
      const res = await fetch("/unlock/api/optin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug: pub.slug, email, segment, consent: true, company }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "That didn't work. Try again.");
      if (!data.leadToken) return setBusy(false);
      track("Lead", { content_name: pub.songTitle, segment });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load per step: fresh server state and a Pixel PageView each page
      window.location.assign(`/unlock/${pub.slug}/claim?l=${encodeURIComponent(data.leadToken)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
      setBusy(false);
    }
  }

  const pct = Math.round((listened / pub.listenSeconds) * 100);
  const left = Math.max(0, Math.ceil(pub.listenSeconds - listened));

  return (
    <div className="space-y-6">
      <TrackOnce event="ViewContent" params={{ content_name: pub.songTitle, content_category: "unlock" }} />
      <div>
        {pub.label && <p className="text-center text-sm text-zinc-400">{pub.label}</p>}
        <Title>{pub.songTitle}</Title>
        <p className="mt-3 text-center text-zinc-300">
          {copy.promise}
          {copy.reward && (
            <>
              {" "}
              <span className="text-white">{copy.reward}</span>.
            </>
          )}
        </p>
      </div>

      <Card>
        <audio ref={audio} src={pub.audioUrl} controls preload="metadata" onTimeUpdate={onTime} onEnded={onEnded} className="w-full" controlsList="nodownload noplaybackrate">
          Your browser can&apos;t play this audio.
        </audio>
        <div className="mt-4" aria-live="polite">
          <div className="h-2 overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-label="Listened" aria-valuemin={0} aria-valuemax={100} aria-valuenow={unlocked ? 100 : pct}>
            <div className="h-full rounded-full bg-[#d4a83a] transition-[width] duration-300" style={{ width: `${unlocked ? 100 : pct}%` }} />
          </div>
          <p className="mt-2 text-sm text-zinc-400">{unlocked ? "Unlocked. Enter your email below." : listened > 0 ? `${left} seconds to go` : "Not started yet"}</p>
        </div>
      </Card>

      {unlocked && (
        <form onSubmit={submit} className="fb-unlock-in space-y-4">
          <Card className="space-y-4">
            <h2 className="text-lg font-semibold text-white">{copy.heading}</h2>
            <div>
              <label htmlFor="unlock-email" className="mb-1.5 block text-sm text-zinc-300">
                Email
              </label>
              <input id="unlock-email" type="email" required autoComplete="email" inputMode="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </div>
            <fieldset>
              <legend className="mb-2 text-sm text-zinc-300">I&apos;m here as a…</legend>
              <RadioGroup.Root value={segment} onValueChange={(v) => setSegment(v as "listener" | "artist")} className="grid grid-cols-2 gap-2" aria-label="Listener or artist" required>
                {(
                  [
                    ["listener", "Listener", "I'm here for the music"],
                    ["artist", "Artist", "I make music too"],
                  ] as const
                ).map(([value, label, hint]) => (
                  <RadioGroup.Item
                    key={value}
                    value={value}
                    className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-3 text-left transition data-[state=checked]:border-[#d4a83a] data-[state=checked]:bg-[#d4a83a]/10 focus-visible:outline-2 focus-visible:outline-[#d4a83a]"
                  >
                    <span className="block font-semibold text-white">{label}</span>
                    <span className="block text-xs text-zinc-400">{hint}</span>
                  </RadioGroup.Item>
                ))}
              </RadioGroup.Root>
            </fieldset>
            {/* Hidden from people; bots fill it in. */}
            <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
            {error && <Notice tone="error">{error}</Notice>}
            <button type="submit" className={btn} disabled={busy}>
              {busy ? copy.busy : copy.button}
            </button>
            <p className="text-xs leading-snug text-zinc-500">{consentText(pub.artist, !!pub.giftName || !!pub.item)}</p>
          </Card>
        </form>
      )}
    </div>
  );
}
