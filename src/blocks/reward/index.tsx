import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, Check, Gift as Icon, Lock, LockOpen, Mail, PartyPopper } from "lucide-react";
import { formatSeconds, useRuntime, type LockStatus, type Runtime } from "@/runtime/context";
import { Overlay } from "@/runtime/Overlay";
import type { Block } from "@/lib/types";
import type { BlockDef } from "../types";
import { actionFields, joinedSkipTo, runAction } from "../button";
import { FormBody } from "../form";
import { inbox, InboxView } from "../inbox";
import { findBlock } from "@/lib/tree";
import { bool, imageOr, onCoverError, premiumButton, shineClass, str, videoThumbnail } from "../shared";

// A card that shows a progress bar while locked, then opens into the reward:
// a photo, what's inside, and a button. Set what unlocks it in the Unlock tab.
export const reward: BlockDef = {
  type: "reward",
  label: "Reward card",
  icon: Icon,
  group: "Action",
  handlesLock: true,
  styleDefaults: { align: "center", spaceAbove: "m" },
  defaults: () => ({
    lockedText: "Watch for 30 seconds to unlock an exclusive fan reward",
    teaser: true,
    teaserTitle: "Exclusive fan content",
    title: "Unlocked!",
    subtitle: "Exclusive fan content",
    image: "",
    items: "Behind-the-scenes video\nExclusive photo pack\nEarly access to new music",
    label: "Get the fan pack",
    action: "next",
    step: "",
    url: "",
    newTab: false,
    target: "",
    form: "",
  }),
  fields: [
    { key: "lockedText", label: "While locked", kind: "textarea", rows: 2 },
    { key: "teaser", label: "Show a locked preview row under it", kind: "toggle" },
    { key: "teaserTitle", label: "Preview row text", kind: "text", showIf: (p) => p.teaser === true },
    { key: "title", label: "Unlocked title", kind: "text" },
    { key: "subtitle", label: "Unlocked subtitle", kind: "text" },
    { key: "image", label: "Photo (optional)", kind: "image", help: "Leave empty to use the cover of the video on this page." },
    { key: "items", label: "What's inside (one per line)", kind: "textarea", rows: 4 },
    { key: "label", label: "Button label", kind: "text" },
    ...actionFields,
  ],
  summary: (p) => str(p.title) || "Reward card",
  Render: function RewardRender({ block, lock }) {
    const rt = useRuntime();
    const photo = imageOr(block.props.image, videoThumbnail(rt.step.blocks));
    return lock.unlocked ? <Unlocked block={block} rt={rt} photo={photo} /> : <Locked block={block} rt={rt} lock={lock} photo={photo} />;
  },
};

// ---------- shared look --------------------------------------------------------

// A thin gradient edge (gold fading out) around a softly lit panel.
function Frame({
  glow,
  className = "",
  ref,
  children,
}: {
  glow?: boolean;
  className?: string;
  ref?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={ref}
      className={`relative rounded-[1.75rem] p-px ${
        glow
          ? "bg-[linear-gradient(160deg,var(--fb-accent),color-mix(in_srgb,var(--fb-accent)_25%,transparent)_45%,color-mix(in_srgb,var(--fb-accent)_70%,transparent))] shadow-[0_0_50px_-6px_color-mix(in_srgb,var(--fb-accent)_40%,transparent)]"
          : "bg-[linear-gradient(160deg,color-mix(in_srgb,var(--fb-accent)_45%,transparent),color-mix(in_srgb,var(--fb-text)_8%,transparent)_40%,color-mix(in_srgb,var(--fb-text)_4%,transparent))]"
      } ${className}`}
    >
      <div
        className={`relative overflow-hidden rounded-[calc(1.75rem-1px)] px-6 py-7 text-center ${
          glow
            ? "bg-[radial-gradient(120%_80%_at_50%_0%,color-mix(in_srgb,var(--fb-accent)_16%,var(--fb-surface)),var(--fb-surface)_70%)]"
            : "bg-[radial-gradient(120%_80%_at_50%_0%,color-mix(in_srgb,var(--fb-accent)_6%,var(--fb-surface)),var(--fb-surface)_70%)]"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function Badge({ open, live }: { open: boolean; live: boolean }) {
  const I = open ? LockOpen : Lock;
  return (
    <span
      className={`mx-auto flex size-16 items-center justify-center rounded-full border border-[color-mix(in_srgb,var(--fb-accent)_70%,transparent)] bg-[radial-gradient(circle,color-mix(in_srgb,var(--fb-accent)_18%,transparent),transparent_70%)] text-[var(--fb-accent)] shadow-[0_0_24px_color-mix(in_srgb,var(--fb-accent)_25%,transparent)] ${
        live ? (open ? "fb-pop" : "fb-breathe") : ""
      }`}
    >
      <I className="size-7" strokeWidth={1.6} aria-hidden />
    </span>
  );
}

// ---------- locked -------------------------------------------------------------

function Locked({ block, rt, lock, photo }: { block: Block; rt: Runtime; lock: LockStatus; photo: string }) {
  const p = block.props;
  const total = lock.total;
  const done = total > 0 && lock.remaining !== null ? Math.min(total, Math.max(0, total - lock.remaining)) : 0;
  const pct = total > 0 ? (done / total) * 100 : 0;

  // Playing right now? Only for "listened" unlocks, from the player's last report.
  const listen = block.unlock?.when.find((t) => t.kind === "listened");
  const media = listen?.kind === "listened" ? findBlock(rt.step.blocks, listen.blockId) : null;
  const last = listen && listen.kind === "listened" ? rt.state.lastListenAt[listen.blockId] : undefined;
  const playing = rt.mode === "live" && last !== undefined && rt.state.now - last < 1500;
  const status = !listen || rt.mode !== "live" ? null : playing ? (media?.type === "music" ? "Keep listening…" : "Keep watching…") : done > 0 ? "Paused. Press play to keep going." : "Press play to start.";

  return (
    <div className="space-y-3">
      <Frame>
        <Badge open={false} live={playing} />
        <p className="mx-auto mt-5 max-w-[17rem] text-[19px] leading-snug font-medium text-balance">{str(p.lockedText)}</p>
        {total > 0 && (
          <>
            <div
              className="relative mt-6 h-2.5 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--fb-text)_10%,transparent)] shadow-[inset_0_1px_2px_rgb(0_0_0/0.5)]"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={Math.floor(done)}
              aria-label="Unlock progress"
            >
              <div
                className="relative h-full overflow-hidden rounded-full bg-[linear-gradient(90deg,color-mix(in_srgb,var(--fb-accent)_70%,black),var(--fb-accent)_70%,color-mix(in_srgb,var(--fb-accent)_60%,white))] shadow-[0_0_14px_color-mix(in_srgb,var(--fb-accent)_70%,transparent)] transition-[width] duration-300 ease-linear"
                style={{ width: `${pct}%` }}
              >
                {playing && <span aria-hidden className="fb-shimmer absolute inset-y-0 left-0 w-1/3 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.55),transparent)]" />}
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 text-sm">
              <span className="text-left text-[var(--fb-muted)]" aria-live="polite">
                {status}
              </span>
              <span className="shrink-0 font-medium tabular-nums">
                {formatSeconds(done)} <span className="text-[var(--fb-muted)]">/ {formatSeconds(total)}</span>
              </span>
            </div>
          </>
        )}
      </Frame>
      {bool(p.teaser) && (
        <div className="flex items-center gap-4 rounded-2xl border border-[color-mix(in_srgb,var(--fb-text)_7%,transparent)] bg-[color-mix(in_srgb,var(--fb-surface)_80%,transparent)] p-2.5 text-left">
          <span className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-[color-mix(in_srgb,var(--fb-text)_8%,transparent)]">
            {photo && (
              // eslint-disable-next-line @next/next/no-img-element -- images come from any host the artist picks
              <img src={photo} alt="" aria-hidden onError={onCoverError} className="size-full scale-110 object-cover blur-[6px] brightness-50" />
            )}
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex size-8 items-center justify-center rounded-full bg-[rgb(0_0_0/0.45)] text-[var(--fb-text)] backdrop-blur-sm">
                <Lock className="size-4" aria-hidden />
              </span>
            </span>
          </span>
          <span className="min-w-0">
            <span className="block font-semibold">{str(p.teaserTitle)}</span>
            {total > 0 && <span className="block text-sm text-[var(--fb-muted)]">Unlocks after {formatSeconds(total)}</span>}
          </span>
        </div>
      )}
    </div>
  );
}

// ---------- unlocked -----------------------------------------------------------

const SPARKS = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  const d = 70 + (i % 3) * 22;
  return { x: Math.round(Math.cos(a) * d), y: Math.round(Math.sin(a) * d), big: i % 2 === 0 };
});

// A short buzz on phones that support it, the moment the reward opens.
function Haptic() {
  useEffect(() => {
    navigator.vibrate?.([18, 40, 28]);
  }, []);
  return null;
}

// If the card opens while it's off screen (the fan is watching the video above
// it), a small note rises from the bottom. Tap it to jump to the reward. It
// goes away once the card is on screen.
function OffscreenNote({ target, label }: { target: React.RefObject<HTMLDivElement | null>; label: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = target.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    let first = true;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) setShow(false);
        else if (first) setShow(true);
        first = false;
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [target]);
  if (!show) return null;
  return (
    <Overlay>
    <button
      type="button"
      onClick={() => target.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
      className="fb-sheet fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto flex w-max max-w-[calc(100%-2rem)] items-center gap-2 rounded-full bg-[var(--fb-accent)] py-3 pr-5 pl-4 text-[15px] font-semibold text-[var(--fb-accent-text)] shadow-[0_10px_30px_-6px_color-mix(in_srgb,var(--fb-accent)_70%,transparent)]"
    >
      <LockOpen className="size-4.5" aria-hidden />
      {label}
      <ArrowDown className="size-4.5" aria-hidden />
    </button>
    </Overlay>
  );
}

function Unlocked({ block, rt, photo }: { block: Block; rt: Runtime; photo: string }) {
  const p = block.props;
  const live = rt.mode === "live";
  // Celebrate only the moment it's earned, not on a return visit.
  const celebrate = live && !rt.state.remembered[block.id];
  const card = useRef<HTMLDivElement>(null);
  const skip = joinedSkipTo(rt, p);

  // A form set to "Inside the Reward card" opens here instead of a pop-up or
  // a new page: reward → email boxes → "You're in". Only this card changes,
  // so the video above keeps playing.
  const form = p.action === "form" ? findBlock(rt.step.blocks, str(p.form)) : null;
  const inCard = live && form?.props.display === "card";
  const [stage, setStage] = useState<"reward" | "form" | "done">("reward");
  const [moved, setMoved] = useState(false);
  const go = (next: "reward" | "form" | "done") => {
    setStage(next);
    setMoved(true);
    // Keep the card in view as its height changes (and above a phone keyboard).
    requestAnimationFrame(() => card.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };
  const press = () => {
    if (!inCard) return runAction(rt, block.id, p);
    rt.click(block.id, str(p.label) || str(p.buttonLabel));
    go(rt.state.joined && rt.state.fan ? "done" : "form");
  };
  const sparkle = celebrate && !moved;
  // "You're in" uses the settings of the inbox block on the form's next page, if there is one.
  const afterStep = form?.props.after === "step" ? rt.funnel.steps.find((st) => st.id === form.props.afterStep) : undefined;
  const inboxProps = afterStep?.blocks.find((b) => b.type === "inbox")?.props ?? inbox.defaults();
  const cover = videoThumbnail(rt.step.blocks);
  const back = cover && cover !== photo ? cover : "";
  const items = str(p.items)
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <>
    {/* Outside the card: its entrance animation would pin a fixed note to it. */}
    {celebrate && <OffscreenNote target={card} label={`${str(p.teaserTitle) || "Reward"} unlocked`} />}
    <Frame glow ref={card} className={celebrate ? "fb-reveal" : ""}>
      {sparkle && <Haptic />}
      {stage === "form" && form && (
        <div key="form" className="fb-fade">
          <button
            type="button"
            onClick={() => go("reward")}
            className="absolute top-4 left-4 flex items-center gap-1 rounded-full px-2 py-1 text-sm text-[var(--fb-muted)] transition hover:text-[var(--fb-text)]"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Back
          </button>
          <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full border border-[color-mix(in_srgb,var(--fb-accent)_70%,transparent)] bg-[radial-gradient(circle,color-mix(in_srgb,var(--fb-accent)_18%,transparent),transparent_70%)] text-[var(--fb-accent)] shadow-[0_0_24px_color-mix(in_srgb,var(--fb-accent)_25%,transparent)]">
            <Mail className="size-6" strokeWidth={1.6} aria-hidden />
          </span>
          <FormBody block={form} inCard onDone={() => go("done")} />
        </div>
      )}
      {stage === "done" && (
        <div key="done" className="fb-fade">
          <InboxView p={inboxProps} live fan={rt.state.fan} compact onChangeEmail={() => go("form")} onExtra={() => rt.click(block.id, str(inboxProps.extraLabel))} />
        </div>
      )}
      {stage === "reward" && (
      <div key="reward" className={moved ? "fb-fade" : ""}>
      <div className="relative">
        <Badge open live={sparkle} />
        {sparkle && (
          <span aria-hidden className="pointer-events-none absolute top-8 left-1/2">
            {SPARKS.map((s, i) => (
              <span
                key={i}
                className={`fb-spark absolute rounded-full ${s.big ? "size-2 bg-[var(--fb-accent)]" : "size-1.5 bg-[var(--fb-text)]"}`}
                style={{ "--x": `${s.x}px`, "--y": `${s.y}px`, animationDelay: `${(i % 4) * 30}ms` } as React.CSSProperties}
              />
            ))}
          </span>
        )}
      </div>
      <p className="mt-4 flex items-center justify-center gap-2 text-[2rem] leading-none font-bold tracking-tight">
        {str(p.title)}
        <PartyPopper className="size-7 text-[var(--fb-accent)]" strokeWidth={1.8} aria-hidden />
      </p>
      {str(p.subtitle) && <p className="mt-2 text-lg text-[color-mix(in_srgb,var(--fb-text)_85%,transparent)]">{str(p.subtitle)}</p>}

      {(photo || items.length > 0) && (
        <div className="mt-6 flex items-center gap-4 text-left">
          {photo && (
            // Two prints, one tucked behind the other, like photos handed over.
            <span className="relative block w-[44%] shrink-0 pt-2 pl-1" aria-hidden>
              {back && (
                <span className="absolute top-0 right-0 block w-[82%] rotate-[7deg] bg-[#f4f1ea] p-1.5 pb-5 shadow-[0_10px_25px_rgb(0_0_0/0.5)]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- as below */}
                  <img src={back} alt="" onError={onCoverError} className="aspect-square w-full object-cover" />
                </span>
              )}
              <span className={`relative block -rotate-[5deg] bg-[#f4f1ea] p-1.5 pb-6 shadow-[0_14px_30px_rgb(0_0_0/0.6)] ${back ? "w-[86%]" : "w-full"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- images come from any host the artist picks */}
                <img src={photo} alt="" onError={onCoverError} className="aspect-square w-full object-cover" />
              </span>
            </span>
          )}
          {items.length > 0 && (
            <ul className="min-w-0 space-y-3">
              {items.map((it, i) => (
                <li key={i} className="flex items-start gap-2.5 text-[15px] leading-snug">
                  <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--fb-accent)_18%,transparent)] text-[var(--fb-accent)]">
                    <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                  </span>
                  {it}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {str(p.label) && (
        <button
          type="button"
          onClick={press}
          className={`${premiumButton} mt-7`}
        >
          {live && (
            <span aria-hidden className={shineClass} />
          )}
          <span className="relative">{skip ? "You're in. See what's next" : str(p.label)}</span>
          <ArrowRight className="relative size-5 transition-transform group-hover:translate-x-1" aria-hidden />
        </button>
      )}
      </div>
      )}
    </Frame>
    </>
  );
}
