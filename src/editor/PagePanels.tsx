"use client";

// What belongs to a page, and what belongs to the whole funnel: its look, and
// its link.

import { ArrowLeft, ArrowRight, Copy, Trash2 } from "lucide-react";
import { useContext, useState, type Dispatch, type ReactNode } from "react";
import { useCopy } from "@/components/useCopy";
import { isPixelId, pixelIdFrom } from "@/lib/checks";
import { addressProblem, funnelUrl, withoutHttp } from "@/lib/site";
import type { Funnel, Step, Theme } from "@/lib/types";
import { contrastWarnings, LOOKS, textOn, themeFrom } from "./colour";
import { Choice, ColourInput, input, Row } from "./fields";
import { ImageField } from "./ImageField";
import { OwnDomainLink } from "./OwnDomainLink";
import { RootContext } from "./RootContext";
import type { Action } from "./store";

function Part({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {about && <p className="mt-1 text-[0.8125rem] leading-snug text-muted-foreground">{about}</p>}
      </div>
      {children}
    </section>
  );
}

// The funnel's own address: example.page/mia/{address}. Typed here, used only
// when "Use this address" is pressed, because a live funnel moves to the new
// link straight away (the old one stops working).
function AddressField({ slug, onChange }: { slug: string; onChange: (slug: string) => void }) {
  const [text, setText] = useState(slug);
  const [copied, copyWords] = useCopy();
  const clean = text.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const problem = clean === slug ? null : addressProblem(clean);
  const root = useContext(RootContext);
  const link = (s: string) => withoutHttp(funnelUrl(root, s));
  const copy = () => {
    const url = funnelUrl(root, slug);
    copyWords(url.startsWith("/") ? location.origin + url : url);
  };
  return (
    <div className="space-y-1.5">
      <label htmlFor="funnel-address" className="block text-[0.8125rem] font-medium text-foreground/90">
        Funnel web address
      </label>
      <input id="funnel-address" className={input} value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="none" spellCheck={false} />
      {clean !== slug ? (
        <>
          {problem ? (
            <p className="text-xs text-destructive" role="alert">
              {problem}
            </p>
          ) : (
            <p className="text-xs leading-snug [overflow-wrap:anywhere] text-muted-foreground">
              New link: <strong className="font-medium text-foreground">{link(clean)}</strong>. If this funnel is live, it moves to the new link as soon as you press the button, and the old link stops working.
            </p>
          )}
          <button type="button" disabled={!!problem} onClick={() => onChange(clean)} className="h-9 w-full rounded-md bg-foreground text-sm font-medium text-background hover:bg-foreground/90 disabled:opacity-40">
            Use this address
          </button>
        </>
      ) : (
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="[overflow-wrap:anywhere]">{link(slug)}</span>
          <button type="button" onClick={copy} className="font-medium text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
            {copied ? "Copied" : "Copy"}
          </button>
        </p>
      )}
      <OwnDomainLink className="pt-1 text-xs" />
    </div>
  );
}

export function LinkPanel({ funnel, dispatch }: { funnel: Funnel; dispatch: Dispatch<Action> }) {
  const t = funnel.theme;
  const set = (patch: Partial<Theme>) => dispatch({ type: "updateTheme", patch });
  const badPixel = !!t.pixelId && !isPixelId(t.pixelId);
  return (
    <div className="space-y-6">
      <AddressField key={funnel.slug} slug={funnel.slug} onChange={(slug) => dispatch({ type: "updateFunnel", patch: { slug } })} />
      <Part title="When the link is shared" about="What shows in Messages, WhatsApp, Instagram and Facebook. Left empty, it uses the Cover on your first page. Changes show after you publish.">
        <Row label="Title">
          <input className={input} value={t.shareTitle ?? ""} maxLength={90} onChange={(e) => set({ shareTitle: e.target.value })} />
        </Row>
        <Row label="Short description">
          <textarea className={`${input} min-h-16`} value={t.shareText ?? ""} maxLength={200} onChange={(e) => set({ shareText: e.target.value })} />
        </Row>
        <ImageField label="Picture" help="A wide photo (about 1200 × 630) looks best." value={t.shareImage ?? ""} onChange={(v) => set({ shareImage: v })} />
      </Part>
      <Part title="Facebook and Instagram ads" about="Running ads? Add your Meta Pixel, and Meta sees which ads bring visits (PageView) and sign-ups (Lead).">
        <Row label="Meta Pixel ID (optional)" help="Paste the number, or the whole code from Meta. If you use it, say so in your privacy policy.">
          <input className={input} value={t.pixelId ?? ""} onChange={(e) => set({ pixelId: pixelIdFrom(e.target.value) })} aria-invalid={badPixel} />
          {badPixel && <span className="block text-xs text-destructive">It&apos;s a number, 5 to 20 digits.</span>}
        </Row>
      </Part>
    </div>
  );
}

export function PagePanel({ funnel, step, dispatch, onDelete }: { funnel: Funnel; step: Step; dispatch: Dispatch<Action>; onDelete: (step: Step) => void }) {
  const at = funnel.steps.findIndex((s) => s.id === step.id);
  const link = withoutHttp(funnelUrl(useContext(RootContext), funnel.slug));
  const act =
    "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm hover:bg-accent disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-4 [&_svg]:text-muted-foreground";
  return (
    <div className="space-y-5">
      <Row label="Page name" help="Only you see this.">
        <input className={input} value={step.name} onChange={(e) => dispatch({ type: "updateStep", stepId: step.id, patch: { name: e.target.value } })} />
      </Row>
      <Row label="Web address" help={at === 0 ? `Fans start here, at ${link}` : `${link}/${step.slug}`}>
        <input className={input} value={step.slug} autoCapitalize="none" spellCheck={false} onChange={(e) => dispatch({ type: "updateStep", stepId: step.id, patch: { slug: e.target.value } })} />
      </Row>
      <div className="-mx-3 border-t pt-3">
        <button type="button" className={act} disabled={at === 0} onClick={() => dispatch({ type: "moveStep", stepId: step.id, dir: -1 })}>
          <ArrowLeft aria-hidden /> Move left
        </button>
        <button type="button" className={act} disabled={at === funnel.steps.length - 1} onClick={() => dispatch({ type: "moveStep", stepId: step.id, dir: 1 })}>
          <ArrowRight aria-hidden /> Move right
        </button>
        <button type="button" className={act} onClick={() => dispatch({ type: "duplicateStep", stepId: step.id })}>
          <Copy aria-hidden /> Duplicate this page
        </button>
        <button type="button" className={act} disabled={funnel.steps.length <= 1} onClick={() => onDelete(step)}>
          <Trash2 aria-hidden /> Delete this page
        </button>
      </div>
    </div>
  );
}

const FONTS = [
  { value: "sans", label: "Clean", className: "font-[family-name:var(--font-geist-sans)]" },
  { value: "serif", label: "Classic", className: "font-serif" },
  { value: "mono", label: "Typewriter", className: "font-mono" },
] as const;

export function LookPanel({ funnel, dispatch }: { funnel: Funnel; dispatch: Dispatch<Action> }) {
  const t = funnel.theme;
  const set = (patch: Partial<Theme>) => dispatch({ type: "updateTheme", patch });
  const colours: { key: "background" | "surface" | "text" | "muted" | "accent" | "accentText"; label: string }[] = [
    { key: "background", label: "Background" },
    { key: "surface", label: "Panels" },
    { key: "text", label: "Text" },
    { key: "muted", label: "Quiet text" },
    { key: "accent", label: "Buttons" },
    { key: "accentText", label: "Button text" },
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2">
        {LOOKS.map((l) => {
          const on = t.background.toLowerCase() === l.background && t.accent.toLowerCase() === l.accent;
          const look = themeFrom(l.background, l.accent);
          return (
            <button
              key={l.name}
              type="button"
              onClick={() => set(look)}
              aria-pressed={on}
              className={`rounded-md p-1 text-left outline-2 transition-[outline-color] ${on ? "outline-foreground" : "outline-transparent hover:outline-foreground/25"}`}
            >
              {/* A page in miniature: a title, a line, a button. */}
              <span className="flex h-20 flex-col justify-end gap-1.5 rounded-[9px] p-3 ring-1 ring-white/10 ring-inset" style={{ background: l.background }}>
                <span className="h-2 w-3/5 rounded-full" style={{ background: look.text }} />
                <span className="h-1.5 w-2/5 rounded-full" style={{ background: look.muted }} />
                <span className="mt-1 h-4 w-full rounded-full" style={{ background: l.accent }} />
              </span>
              <span className="block px-1 pt-1.5 pb-0.5 text-[0.8125rem] font-medium">{l.name}</span>
            </button>
          );
        })}
      </div>
      <Part title="Your colours">
        <div className="grid grid-cols-2 gap-3">
          <Row label="Brand">
            <ColourInput value={t.accent} onChange={(v) => set({ accent: v, accentText: textOn(v) })} />
          </Row>
          <Row label="Background">
            <ColourInput value={t.background} onChange={(v) => set(themeFrom(v, t.accent))} />
          </Row>
        </div>
        {contrastWarnings(t).map((w) => (
          <div key={w.message} role="alert" className="flex items-start gap-3 rounded-md bg-warn/12 px-3 py-2.5 text-xs leading-snug">
            <span className="flex-1">{w.message}</span>
            <button type="button" onClick={() => set(w.fix)} className="shrink-0 font-semibold underline underline-offset-2">
              Fix it
            </button>
          </div>
        ))}
        <details>
          <summary className="cursor-pointer text-[0.8125rem] text-muted-foreground hover:text-foreground">Set each colour yourself</summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {colours.map((c) => (
              <Row key={c.key} label={c.label}>
                <ColourInput value={t[c.key]} onChange={(v) => set({ [c.key]: v })} />
              </Row>
            ))}
          </div>
        </details>
      </Part>
      <Part title="Type and shape">
        <Choice label="Headings" value={t.headingFont} onChange={(headingFont) => set({ headingFont })} options={FONTS} />
        <Choice label="Everything else" value={t.bodyFont} onChange={(bodyFont) => set({ bodyFont })} options={FONTS} />
        <Choice
          label="Corners"
          value={t.radius}
          onChange={(radius) => set({ radius })}
          options={[
            { value: "none", label: "Square" },
            { value: "s", label: "Soft" },
            { value: "m", label: "Round" },
            { value: "l", label: "Extra" },
          ]}
        />
      </Part>
    </div>
  );
}
