"use client";

// Making a funnel: add your name, title and link (all optional), and watch the
// real pages fill in beside it. If they tell us about themself, the AI writes
// its words to suit them (about: null while that's off).

import { useRouter } from "next/navigation";
import { useDeferredValue, useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Page, PageHeader } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { LOOKS, themeFrom } from "@/editor/colour";
import { ImageField } from "@/editor/ImageField";
import { PhonePreview } from "@/editor/PhonePreview";
import type { Starter, StarterDetails } from "@/editor/starters";
import { parseEmbed } from "@/lib/embeds";
import { toInput, withOffset } from "@/lib/moment";
import type { Funnel, Theme } from "@/lib/types";
import { useInBrowser } from "@/lib/useInBrowser";
import { DraftsContext } from "@/runtime/fanApi";
import { makeFunnel, writeForMe } from "./actions";
import type { Last } from "./StarterCard";
import { useStarter } from "./useStarter";

function Ask({ label, help, children }: { label: string; help?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[0.8125rem] font-medium text-foreground/90">
        {label}
      </label>
      {children(id)}
      {help && <p className="text-[0.8125rem] leading-5 text-pretty text-muted-foreground">{help}</p>}
    </div>
  );
}

const isWeb = (v: string) => /^https?:\/\/[^\s/]+\.\S+/i.test(v.trim());

// A link they paste. If it can't work, it says so as soon as they leave the box.
function AskLink({ label, help, value, placeholder, plays, onChange }: { label: string; help?: string; value: string; placeholder: string; plays?: boolean; onChange: (v: string) => void }) {
  const [left, setLeft] = useState(false);
  const wrong = left && !!value.trim() && !(plays ? parseEmbed(value) : isWeb(value));
  return (
    <Ask label={label} help={wrong ? undefined : help}>
      {(id) => (
        <>
          <Input
            id={id}
            value={value}
            maxLength={2000}
            inputMode="url"
            autoComplete="off"
            placeholder={placeholder}
            aria-invalid={wrong || undefined}
            aria-describedby={wrong ? `${id}-wrong` : undefined}
            onBlur={() => setLeft(true)}
            onChange={(e) => {
              setLeft(false);
              onChange(e.target.value);
            }}
          />
          {wrong && (
            <p id={`${id}-wrong`} role="alert" className="text-[0.8125rem] leading-5 text-pretty text-destructive">
              {plays ? "We can't play that link. Paste one from Spotify, SoundCloud, YouTube, Vimeo or Apple Music." : "That needs to be a full link, starting with https://"}
            </p>
          )}
        </>
      )}
    </Ask>
  );
}

export function StarterDetailsForm({ starter, last, about }: { starter: Starter; last: Last; about: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // A video has its own cover, so the photo they used last would only hide it.
  const [d, setD] = useState<StarterDetails>({ artist: last.artist, photo: starter.kind === "video" ? "" : last.photo });
  const [look, setLook] = useState<Partial<Theme>>(last.look ?? themeFrom(LOOKS[0].background, LOOKS[0].accent));
  const { funnel, extras, drafts } = useStarter(starter.kind, d, look);
  const [told, setTold] = useState(about ?? "");
  const [doing, setDoing] = useState<"" | "writing" | "making">("");
  const [stuck, setStuck] = useState(false); // the AI didn't work, so they can go on without it
  const blank = starter.kind === "blank";
  const writes = about !== null && !blank && told.trim().length >= 20;
  const shown = useDeferredValue(funnel);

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
  const { title, link, gift, date, price } = starter.asks;
  const ours = LOOKS.map((l) => ({ name: l.name, theme: themeFrom(l.background, l.accent) as Partial<Theme> }));
  const mine = last.look && !LOOKS.some((l) => l.background === last.look!.background && l.accent === last.look!.accent) ? [{ name: "Last used", theme: last.look }] : [];
  const looks = [...mine, ...ours];

  return (
    <Page>
      <PageHeader back={{ href: "/new", label: "All templates" }} title={starter.name} description={starter.about} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] xl:gap-16">
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            make(false);
          }}
          className="max-w-xl space-y-6"
        >
          {!blank && (
            <Ask label="Artist name">
              {(id) => <Input id={id} value={d.artist ?? ""} maxLength={80} autoComplete="off" placeholder="Your artist name" onChange={(e) => set({ artist: e.target.value })} />}
            </Ask>
          )}
          {title && (
            <Ask label={title.label}>
              {(id) => <Input id={id} value={d.title ?? ""} maxLength={100} autoComplete="off" placeholder={title.placeholder} onChange={(e) => set({ title: e.target.value })} />}
            </Ask>
          )}
          {link && (
            <AskLink label={link.label} value={d.link ?? ""} placeholder={link.placeholder} plays={link.plays} onChange={(v) => set({ link: v })} />
          )}
          {gift && (
            <AskLink
              label={gift.label}
              help="Paste a share link from Dropbox, Google Drive or your website. Fans get it the moment they join."
              value={d.gift ?? ""}
              placeholder="https://www.dropbox.com/..."
              onChange={(v) => set({ gift: v })}
            />
          )}
          {price && (
            <Ask label={price.label} help="Fans see it before they apply.">
              {(id) => <Input id={id} value={d.price ?? ""} maxLength={60} autoComplete="off" placeholder={price.placeholder} onChange={(e) => set({ price: e.target.value })} />}
            </Ask>
          )}
          {date && (
            <Ask label={date.label}>
              {(id) => <Input id={id} type="datetime-local" value={toInput(d.date ?? "")} onChange={(e) => set({ date: withOffset(e.target.value) })} />}
            </Ask>
          )}
          {!blank && <ImageField label="Photo" help={starter.kind === "video" ? "Leave empty to use the cover of the video." : undefined} value={d.photo ?? ""} onChange={(photo) => set({ photo })} />}
          {about !== null && !blank && (
            <Ask label="About you and your music (optional)" help={<>AI uses this to write your page{extras.emails ? " and emails" : ""} the way you&apos;d say it. You check it all before anyone sees it.</>}>
              {(id) => (
                <Textarea
                  id={id}
                  value={told}
                  rows={5}
                  maxLength={3000}
                  placeholder="Where you're from, how you started, the songs fans should hear first and what's behind them, and what you'd love fans to do."
                  onChange={(e) => {
                    setTold(e.target.value);
                    setStuck(false);
                  }}
                />
              )}
            </Ask>
          )}
          <fieldset className="@container">
            <legend className="text-[0.8125rem] font-medium text-foreground/90">Colours</legend>
            <div className="mt-2 grid grid-cols-4 gap-x-2 gap-y-3 @min-[30rem]:grid-cols-8">
              {looks.map((l) => {
                const on = l.theme.background === look.background && l.theme.accent === look.accent;
                return (
                  <button key={l.name} type="button" aria-pressed={on} onClick={() => setLook(l.theme)} className="group rounded-lg text-xs text-muted-foreground transition-colors hover:text-foreground aria-pressed:text-foreground">
                    <span
                      className={`grid h-11 place-items-center rounded-lg ring-1 transition-shadow ${on ? "ring-2 ring-foreground" : "ring-foreground/15 group-hover:ring-foreground/40"}`}
                      style={{ background: l.theme.background }}
                    >
                      <span className="size-4 rounded-full" style={{ background: l.theme.accent }} />
                    </span>
                    <span className="mt-1.5 block">{l.name}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-3 border-t pt-6">
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <Button type="submit" size="lg" disabled={pending} className="font-semibold">
                {pending ? (doing === "writing" ? "Writing it to suit you…" : "Making it…") : stuck && writes ? "Try the AI again" : "Make my funnel"}
              </Button>
              {stuck && writes && !pending && (
                <Button type="button" size="lg" variant="outline" onClick={() => make(true)}>
                  Make it with our usual words
                </Button>
              )}
              <p className="text-[0.8125rem] text-muted-foreground">{pending && doing === "writing" ? "This can take up to a minute." : "Only you can see it until you publish."}</p>
            </div>
          </div>
        </form>
        <DraftsContext.Provider value={drafts}>
          <LivePreview funnel={shown} />
        </DraftsContext.Provider>
      </div>
    </Page>
  );
}

const TALL = "h-[min(46rem,calc(100dvh-9rem))]";

// Every page it comes with, drawn by the same code fans get.
function LivePreview({ funnel }: { funnel: Funnel }) {
  const ready = useInBrowser();
  const [at, setAt] = useState(0);
  const step = funnel.steps[at] ?? funnel.steps[0];
  return (
    <div className="mx-auto w-full max-w-[24rem] lg:sticky lg:top-8 lg:self-start">
      {funnel.steps.length > 1 && (
        <div role="group" aria-label="Pages" className="mb-4 flex justify-center gap-1 overflow-x-auto [scrollbar-width:none]">
          {funnel.steps.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === step.id}
              onClick={() => setAt(i)}
              className="h-8 shrink-0 rounded-md px-3 text-[0.8125rem] font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-foreground/10 aria-pressed:text-foreground"
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      {ready ? <PhonePreview key={step.id} funnel={funnel} stepId={step.id} className={TALL} /> : <Skeleton className={`rounded-[2rem] ${TALL}`} />}
    </div>
  );
}
