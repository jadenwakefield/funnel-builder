"use client";

// Making a funnel: pick what it's for, add your name, title and link (all
// optional), and watch the real page fill in beside it.

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { createFunnel } from "@/app/actions/funnels";
import { newBlock } from "@/blocks/registry";
import { LOOKS, themeFrom } from "@/editor/colour";
import { ImageField } from "@/editor/Settings";
import { buildStarter, fillStarter, STARTERS, type Starter, type StarterDetails, type StarterKind } from "@/editor/starters";
import { toInput, withOffset } from "@/lib/moment";
import type { Funnel, Theme } from "@/lib/types";
import { EditorRuntime } from "@/runtime/context";
import { BlockList, PageRoot } from "@/runtime/RenderPage";
import { StarterThumb } from "./StarterThumb";

export function StarterGallery({ lastArtist, lastLook }: { lastArtist: string; lastLook: Partial<Theme> | null }) {
  const [kind, setKind] = useState<StarterKind | null>(null);
  const starter = STARTERS.find((s) => s.kind === kind);
  if (starter) return <Details key={starter.kind} starter={starter} lastArtist={lastArtist} lastLook={lastLook} onBack={() => setKind(null)} />;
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

function Details({ starter, lastArtist, lastLook, onBack }: { starter: Starter; lastArtist: string; lastLook: Partial<Theme> | null; onBack: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [d, setD] = useState<StarterDetails>({ artist: lastArtist });
  const [look, setLook] = useState<Partial<Theme>>(lastLook ?? themeFrom(LOOKS[0].background, LOOKS[0].accent));
  // Built once, so the preview keeps its blocks (and its player) while typing.
  const [built] = useState(() => buildStarter(starter.kind, newBlock));
  const funnel = useMemo(() => fillStarter(built, d, look), [built, d, look]);
  const shown = useDeferredValue(funnel);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  const make = (e: FormEvent) => {
    e.preventDefault();
    start(async () => {
      setError(null);
      try {
        const res = await createFunnel(funnel);
        if (res.ok) router.push(`/edit/${res.id}`);
        else setError(res.error);
      } catch {
        setError("Couldn't make it. Check your connection and try again.");
      }
    });
  };
  const set = (patch: StarterDetails) => setD((x) => ({ ...x, ...patch }));
  const { title, link, date } = starter.asks;
  const looks = [
    ...(lastLook ? [{ name: "Last used", theme: lastLook }] : []),
    ...LOOKS.map((l) => ({ name: l.name, theme: themeFrom(l.background, l.accent) as Partial<Theme> })),
  ];

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 lg:grid-cols-[1fr_390px] lg:gap-14 lg:py-10">
      <form onSubmit={make} className="max-w-lg">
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
          {pending ? "Making it…" : "Make my funnel"} {!pending && <ArrowRight className="size-4" aria-hidden />}
        </button>
        <p className="mt-2 text-center text-sm text-zinc-500">It stays private until you publish.</p>
        {error && (
          <p className="mt-3 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}
      </form>
      <LivePreview funnel={shown} />
    </div>
  );
}

// The first page, drawn by the same code fans get. Nothing in it can be pressed.
function LivePreview({ funnel }: { funnel: Funnel }) {
  const step = funnel.steps[0];
  return (
    <div className="mx-auto w-full max-w-[390px] lg:sticky lg:top-6 lg:self-start">
      <p className="mb-2 text-center text-xs font-medium text-zinc-500">How it looks to fans</p>
      <div className="h-[min(46rem,calc(100dvh-7rem))] overflow-y-auto rounded-[2rem] border-[6px] border-zinc-900 bg-zinc-900 shadow-xl [scrollbar-width:none]">
        <div inert className="pointer-events-none">
          <EditorRuntime funnel={funnel} step={step} previewUnlocked={false}>
            <PageRoot theme={funnel.theme} className="min-h-[44rem]">
              <BlockList blocks={step.blocks} listRef={{ parentId: null, col: 0 }} />
            </PageRoot>
          </EditorRuntime>
        </div>
      </div>
    </div>
  );
}
