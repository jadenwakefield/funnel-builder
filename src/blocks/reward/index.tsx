import { Check, Gift as Icon, Lock, LockOpen, ArrowRight } from "lucide-react";
import { formatSeconds, useRuntime } from "@/runtime/context";
import type { BlockDef } from "../types";
import { actionFields, runAction } from "../button";
import { bool, imageOr, onCoverError, str, themedButton, videoThumbnail } from "../shared";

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
    { key: "image", label: "Photo link (optional)", kind: "url", placeholder: "https://...", help: "Leave empty to use the cover of the video on this page." },
    { key: "items", label: "What's inside (one per line)", kind: "textarea", rows: 4 },
    { key: "label", label: "Button label", kind: "text" },
    ...actionFields,
  ],
  summary: (p) => str(p.title) || "Reward card",
  Render: function RewardRender({ block, lock }) {
    const rt = useRuntime();
    const p = block.props;
    const card = "rounded-[calc(var(--fb-radius)*1.5)] border px-5 py-6 text-center";

    if (!lock.unlocked) {
      const total = lock.total;
      const remaining = lock.remaining;
      const done = total > 0 && remaining !== null ? Math.min(total, total - remaining) : 0;
      return (
        <div className="space-y-3">
          <div
            className={`${card} border-[color-mix(in_srgb,var(--fb-text)_10%,transparent)] bg-[var(--fb-surface)]`}
            role="status"
            aria-live="polite"
          >
            <span className="mx-auto flex size-14 items-center justify-center rounded-full border-2 border-[var(--fb-accent)] text-[var(--fb-accent)]">
              <Lock className="size-6" aria-hidden />
            </span>
            <p className="mx-auto mt-4 max-w-xs text-lg leading-snug text-balance">{str(p.lockedText)}</p>
            {total > 0 && (
              <>
                <div
                  className="mt-5 h-3 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--fb-text)_12%,transparent)]"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-valuenow={Math.floor(done)}
                  aria-label="Unlock progress"
                >
                  <div
                    className="h-full rounded-full bg-[var(--fb-accent)] transition-[width] duration-300 ease-linear"
                    style={{ width: `${Math.round((done / total) * 100)}%` }}
                  />
                </div>
                <p className="mt-3 text-sm text-[var(--fb-muted)] tabular-nums">
                  {formatSeconds(done)} / {formatSeconds(total)}
                </p>
              </>
            )}
          </div>
          {bool(p.teaser) && (
            <div className="flex items-center gap-4 rounded-[var(--fb-radius)] bg-[var(--fb-surface)] p-3 text-left opacity-80">
              <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-[var(--fb-radius)] bg-[color-mix(in_srgb,var(--fb-text)_10%,transparent)] text-[var(--fb-muted)]">
                <Lock className="size-5" aria-hidden />
              </span>
              <span>
                <span className="block font-semibold">{str(p.teaserTitle)}</span>
                {total > 0 && <span className="block text-sm text-[var(--fb-muted)]">Unlocks after {formatSeconds(total)}</span>}
              </span>
            </div>
          )}
        </div>
      );
    }

    const image = imageOr(p.image, videoThumbnail(rt.step.blocks));
    const items = str(p.items)
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    return (
      <div
        className={`${card} border-[color-mix(in_srgb,var(--fb-accent)_60%,transparent)] bg-[linear-gradient(to_bottom,color-mix(in_srgb,var(--fb-accent)_12%,var(--fb-surface)),var(--fb-surface))] shadow-[0_0_40px_color-mix(in_srgb,var(--fb-accent)_22%,transparent)] ${rt.mode === "live" ? "fb-unlock-in" : ""}`}
      >
        <span className="mx-auto flex size-14 items-center justify-center rounded-full border-2 border-[var(--fb-accent)] text-[var(--fb-accent)]">
          <LockOpen className="size-6" aria-hidden />
        </span>
        <p className="mt-3 text-3xl font-bold">{str(p.title)}</p>
        {str(p.subtitle) && <p className="mt-1 text-lg">{str(p.subtitle)}</p>}
        {(image || items.length > 0) && (
          <div className="mt-5 flex items-center gap-4 text-left">
            {image && (
              // A tilted print, like a photo handed over.
              <span className="w-[38%] shrink-0 -rotate-3 bg-white p-1.5 pb-5 shadow-lg">
                {/* eslint-disable-next-line @next/next/no-img-element -- images come from any host the artist picks */}
                <img src={image} alt="" aria-hidden onError={onCoverError} className="aspect-square w-full object-cover grayscale-[40%]" />
              </span>
            )}
            {items.length > 0 && (
              <ul className="space-y-2.5">
                {items.map((it, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[var(--fb-accent)]" aria-hidden />
                    <span className="leading-snug">{it}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {str(p.label) && (
          <button type="button" onClick={() => runAction(rt, block.id, p)} className={`${themedButton} mt-6 w-full rounded-full`}>
            {str(p.label)} <ArrowRight className="size-5" aria-hidden />
          </button>
        )}
      </div>
    );
  },
};
