"use client";

// Making a funnel: pick what it's for, add your name, title and link (all
// optional), and watch the real page fill in beside it. If they tell us about
// themself, the AI writes its words to suit them (about: null while that's off).

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { newBlock } from "@/blocks/registry";
import { LOOKS, themeFrom } from "@/editor/colour";
import { buildExtras, fillExtras, PARTY_ID, SURVEY_ID } from "@/editor/extras";
import { ImageField } from "@/editor/ImageField";
import { buildStarter, fillStarter, STARTERS, type Starter, type StarterDetails, type StarterKind } from "@/editor/starters";
import { toInput, withOffset } from "@/lib/moment";
import type { Funnel, Theme } from "@/lib/types";
import { PhonePreview } from "@/editor/PhonePreview";
import { DraftsContext, type Drafts } from "@/runtime/fanApi";
import { makeFunnel, writeForMe } from "./actions";
import { StarterThumb } from "./StarterThumb";

export function StarterGallery({ lastArtist, lastLook, about }: { lastArtist: string; lastLook: Partial<Theme> | null; about: string | null }) {
  const [kind, setKind] = useState<StarterKind | null>(null);
  const starter = STARTERS.find((s) => s.kind === kind);
  if (starter) return <Details key={starter.kind} starter={starter} lastArtist={lastArtist} lastLook={lastLook} about={about} onBack={() => setKind(null)} />;
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10">
      <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">What&apos;s it for?</h2>
      <p className="mt-1 text-zinc-600">Pick the closest one. You can change everything after.</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STARTERS.map((s) => (
          <li key={s.kind}>
            <button
              type="button"
              onClick={() => setKind(s.kind)}
              className="group flex size-full items-stretch gap-4 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-3 text-left transition hover:border-zinc-400 hover:shadow-md sm:flex-col sm:gap-0 sm:p-0"
            >
              <StarterThumb kind={s.kind} />
              <span className="block min-w-0 flex-1 py-1 sm:p-4">
                <span className="block font-semibold">{s.name}</span>
                <span className="mt-1 block text-sm leading-snug text-zinc-600">{s.about}</span>
                <span className="mt-2 block text-xs leading-snug text-zinc-500">Best for: {s.good.charAt(0).toLowerCase() + s.good.slice(1)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const input =
  "mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-base font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm";

function Details({ starter, lastArtist, lastLook, about, onBack }: { starter: Starter; lastArtist: string; lastLook: Partial<Theme> | null; about: string | null; onBack: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [d, setD] = useState<StarterDetails>({ artist: lastArtist });
  const [look, setLook] = useState<Partial<Theme>>(lastLook ?? themeFrom(LOOKS[0].background, LOOKS[0].accent));
  // Built once, so the preview keeps its blocks (and its player) while typing.
  const [built] = useState(() => buildStarter(starter.kind, newBlock));
  const funnel = useMemo(() => fillStarter(built, d, look), [built, d, look]);
  const [came] = useState(() => buildExtras(starter.kind));
  const extras = useMemo(() => fillExtras(came, d, Intl.DateTimeFormat().resolvedOptions().timeZone), [came, d]);
  const [told, setTold] = useState(about ?? "");
  const [doing, setDoing] = useState<"" | "writing" | "making">("");
  const [stuck, setStuck] = useState(false); // the AI didn't work, so they can go on without it
  const writes = about !== null && starter.kind !== "blank" && told.trim().length >= 20;
  const shown = useDeferredValue(funnel);
  // The survey or party on the page isn't saved yet, so the preview gets it from here.
  const drafts = useMemo(
    (): Drafts => ({
      surveys: extras.survey ? { [SURVEY_ID]: { ...extras.survey, purpose: extras.survey.purpose ?? "survey", price: extras.survey.price ?? "", closed: false, decided: false, artist: "" } } : {},
      parties: extras.party ? { [PARTY_ID]: { ...extras.party, replay: false, closed: false, saved: false, artist: "" } } : {},
    }),
    [extras],
  );
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  // plainly: with our usual words, whatever they told us about themself.
  const make = (plainly: boolean) => {
    start(async () => {
      setError(null);
      try {
        let kit = { funnel, extras };
        if (writes && !plainly) {
          setDoing("writing");
          const wrote = await writeForMe(kit, told, { artist: d.artist, title: d.title }).catch(() => ({ ok: false as const, error: "The AI took too long. Try again, or make it with our usual words." }));
          if (!wrote.ok) {
            setStuck(true);
            return setError(wrote.error);
          }
          kit = wrote.kit;
        }
        setDoing("making");
        const res = await makeFunnel(kit);
        if (res.ok) router.push(`/edit/${res.id}`);
        else setError(res.error);
      } catch {
        setError("Couldn't make it. Check your connection and try again.");
      }
    });
  };
  const set = (patch: StarterDetails) => setD((x) => ({ ...x, ...patch }));
  const { title, link, date, price } = starter.asks;
  const looks = [
    ...(lastLook ? [{ name: "Last used", theme: lastLook }] : []),
    ...LOOKS.map((l) => ({ name: l.name, theme: themeFrom(l.background, l.accent) as Partial<Theme> })),
  ];

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 lg:grid-cols-[1fr_390px] lg:gap-14 lg:py-10">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          make(false);
        }}
        className="max-w-lg">
        <button type="button" onClick={onBack} className="-ml-2 flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-zinc-600 hover:bg-zinc-200">
          <ArrowLeft className="size-4" aria-hidden /> All starters
        </button>
        <h2 ref={heading} tabIndex={-1} className="mt-3 text-2xl font-bold tracking-tight outline-none sm:text-3xl">
          {starter.name}
        </h2>
        <p className="mt-1 text-zinc-600">{starter.about}</p>

        <div className="mt-6 space-y-5">
          {starter.kind !== "blank" && (
            <label className="block text-sm font-semibold">
              Artist name
              <input className={input} value={d.artist ?? ""} maxLength={80} autoComplete="off" placeholder="Your artist name" onChange={(e) => set({ artist: e.target.value })} />
            </label>
          )}
          {title && (
            <label className="block text-sm font-semibold">
              {title.label}
              <input className={input} value={d.title ?? ""} maxLength={100} autoComplete="off" placeholder={title.placeholder} onChange={(e) => set({ title: e.target.value })} />
            </label>
          )}
          {link && (
            <label className="block text-sm font-semibold">
              {link.label}
              <input className={input} value={d.link ?? ""} maxLength={2000} inputMode="url" autoComplete="off" placeholder={link.placeholder} onChange={(e) => set({ link: e.target.value })} />
            </label>
          )}
          {price && (
            <label className="block text-sm font-semibold">
              {price.label}
              <input className={input} value={d.price ?? ""} maxLength={60} autoComplete="off" placeholder={price.placeholder} onChange={(e) => set({ price: e.target.value })} />
              <span className="mt-1 block text-sm font-normal text-zinc-500">Fans see it before they apply.</span>
            </label>
          )}
          {date && (
            <label className="block text-sm font-semibold">
              {date.label}
              <input type="datetime-local" className={input} value={toInput(d.date ?? "")} onChange={(e) => set({ date: withOffset(e.target.value) })} />
            </label>
          )}
          {starter.kind !== "blank" && (
            <ImageField
              label="Photo"
              help={starter.kind === "video" ? "Leave empty to use the cover of the video." : undefined}
              value={d.photo ?? ""}
              onChange={(photo) => set({ photo })}
            />
          )}
          {about !== null && starter.kind !== "blank" && (
            <label className="block text-sm font-semibold">
              About you and your music (optional)
              <textarea
                className={`${input} leading-relaxed`}
                value={told}
                rows={6}
                maxLength={3000}
                placeholder="Where you're from, how you started, the songs fans should hear first and what's behind them, and what you'd love fans to do."
                onChange={(e) => {
                  setTold(e.target.value);
                  setStuck(false);
                }}
              />
              <span className="mt-1 block text-sm font-normal text-zinc-500">AI uses this to write your page{extras.emails ? " and emails" : ""} the way you&apos;d say it. You check it all before anyone sees it.</span>
            </label>
          )}
          <fieldset>
            <legend className="text-sm font-semibold">Look</legend>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {looks.map((l) => {
                const on = l.theme.background === look.background && l.theme.accent === look.accent;
                return (
                  <button
                    key={l.name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setLook(l.theme)}
                    className={`rounded-lg border p-1.5 text-xs font-medium ${on ? "border-blue-500 ring-2 ring-blue-500/20" : "border-zinc-200 bg-white hover:border-zinc-400"}`}
                  >
                    <span className="flex h-9 items-center justify-center rounded-md border border-black/5" style={{ background: l.theme.background }}>
                      <span className="h-3 w-7 rounded-full" style={{ background: l.theme.accent }} />
                    </span>
                    <span className="mt-1 block">{l.name}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>

        <button type="submit" disabled={pending} className="mt-7 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
          {pending ? (doing === "writing" ? "Writing it to suit you. Up to a minute…" : "Making it…") : stuck && writes ? "Try the AI again" : "Make my funnel"} {!pending && <ArrowRight className="size-4" aria-hidden />}
        </button>
        <p className="mt-2 text-center text-sm text-zinc-500">It stays private until you publish.</p>
        {error && (
          <p className="mt-3 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}
        {stuck && writes && !pending && (
          <button type="button" onClick={() => make(true)} className="mt-3 w-full rounded-lg border border-zinc-300 bg-white px-5 py-3 font-semibold hover:bg-zinc-50">
            Make it with our usual words
          </button>
        )}
      </form>
      <DraftsContext.Provider value={drafts}>
        <LivePreview funnel={shown} />
      </DraftsContext.Provider>
    </div>
  );
}

// The first page, drawn by the same code fans get. Nothing in it can be pressed.
function LivePreview({ funnel }: { funnel: Funnel }) {
  return (
    <div className="mx-auto w-full max-w-[390px] lg:sticky lg:top-6 lg:self-start">
      <p className="mb-2 text-center text-xs font-medium text-zinc-500">How it looks to fans</p>
      <PhonePreview funnel={funnel} className="h-[min(46rem,calc(100dvh-7rem))]" />
    </div>
  );
}
