import { Lock, MousePointerClick as Icon } from "lucide-react";
import { useRuntime, formatSeconds, type Runtime } from "@/runtime/context";
import type { Props } from "@/lib/types";
import type { Field } from "../types";
import type { BlockDef } from "../types";
import { bool, buttonShape, str, themedButton } from "../shared";
import { allBlocks, findBlock } from "@/lib/tree";
import { funnelUrl } from "@/lib/site";

export const ACTIONS = [
  { value: "next", label: "Go to the next step" },
  { value: "step", label: "Go to a step" },
  { value: "url", label: "Open a link" },
  { value: "scroll", label: "Scroll to a block" },
  { value: "form", label: "Open an email form" },
  { value: "share", label: "Let fans share this with a friend" },
];

// What a button does when pressed. The Reward card's button uses the same list.
export const actionFields: Field[] = [
  { key: "action", label: "When pressed", kind: "select", options: ACTIONS },
  { key: "step", label: "Step", kind: "step", showIf: (p) => p.action === "step" },
  { key: "url", label: "Link", kind: "url", placeholder: "https://...", showIf: (p) => p.action === "url" },
  { key: "newTab", label: "Open in a new tab", kind: "toggle", showIf: (p) => p.action === "url" },
  { key: "target", label: "Block to scroll to", kind: "block", types: [], showIf: (p) => p.action === "scroll" },
  { key: "form", label: "Email form to open", kind: "block", types: ["form"], showIf: (p) => p.action === "form" },
];

// A fan who already filled in this button's form skips it and goes straight
// to the page the form leads to. Returns that step, or "" if there isn't one.
export function joinedSkipTo(rt: Runtime, p: Props): string {
  if (p.action !== "form" || !rt.state.joined) return "";
  const f = findBlock(rt.step.blocks, str(p.form));
  return f && f.props.after === "step" ? str(f.props.afterStep) : "";
}

// The block a form is seen in: itself, or the Reward card that holds it. A
// pop-up has no place on the page.
export function formSpot(rt: Runtime, id: string): string {
  const f = findBlock(rt.step.blocks, id);
  if (!f || f.props.display === "popup") return "";
  if (f.props.display !== "card") return id;
  return allBlocks(rt.step.blocks).find((b) => b.type === "reward" && b.props.form === id)?.id ?? "";
}

// A pop-up form opens over the page. A form that's on the page, or inside the
// Reward card, is brought into view instead.
function openFormBlock(rt: Runtime, id: string) {
  const f = findBlock(rt.step.blocks, id);
  if (!f) return;
  if (f.props.display === "popup") return rt.openForm(id);
  const holder = formSpot(rt, id);
  const el = holder ? document.getElementById(`fb-${holder}`) : null;
  el?.scrollIntoView({ behavior: "smooth", block: "center" });
  // Ready to type, without the focus fighting the scroll.
  el?.querySelector<HTMLInputElement>('input:not([tabindex="-1"])')?.focus({ preventScroll: true });
}

// A short message at the bottom of the screen.
function say(message: string) {
  document.getElementById("fb-say")?.remove();
  const el = document.createElement("div");
  el.id = "fb-say";
  el.setAttribute("role", "status");
  el.className = "fixed inset-x-4 bottom-24 z-50 mx-auto w-fit max-w-sm rounded-full bg-white px-5 py-3 text-center text-sm font-semibold break-words text-zinc-900 shadow-xl";
  document.body.append(el);
  el.textContent = message;
  setTimeout(() => el.remove(), 4000);
}

// Opens the phone's own share menu, or copies the link where there isn't one.
// Friends always start at the first page, and count as "Shared by a fan" in the stats.
async function share(rt: Runtime) {
  const url = `${new URL(funnelUrl(rt.funnel.slug), window.location.origin)}?from=friend`;
  const hero = allBlocks(rt.funnel.steps[0]?.blocks ?? []).find((b) => b.type === "hero");
  const title = rt.funnel.theme.shareTitle || str(hero?.props.title);
  try {
    if (navigator.share) return await navigator.share(title ? { title, url } : { url });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") return; // they closed the menu
  }
  try {
    await navigator.clipboard.writeText(url);
    say("Link copied. Paste it to a friend.");
  } catch {
    say(url);
  }
}

export function runAction(rt: Runtime, blockId: string, p: Props) {
  if (rt.mode !== "live") return;
  rt.click(blockId, str(p.label) || str(p.buttonLabel));
  switch (p.action) {
    case "next":
      return rt.nextStep();
    case "step":
      return str(p.step) && rt.goToStep(str(p.step));
    case "url": {
      const url = str(p.url);
      if (!/^(https?:\/\/|mailto:|tel:)/i.test(url)) return;
      if (bool(p.newTab)) window.open(url, "_blank", "noopener,noreferrer");
      else window.location.href = url;
      return;
    }
    case "share":
      return void share(rt);
    case "scroll":
      return document.getElementById(`fb-${str(p.target)}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    case "form": {
      const skip = joinedSkipTo(rt, p);
      if (skip) return rt.goToStep(skip);
      return openFormBlock(rt, str(p.form));
    }
  }
}

export const button: BlockDef = {
  type: "button",
  label: "Button",
  icon: Icon,
  group: "Action",
  handlesLock: true,
  styleDefaults: { align: "center" },
  defaults: () => ({ label: "Continue", action: "next", step: "", url: "", newTab: false, target: "", form: "", fullWidth: true }),
  fields: [
    { key: "label", label: "Label", kind: "text" },
    ...actionFields,
    { key: "fullWidth", label: "Full width", kind: "toggle" },
  ],
  summary: (p) => str(p.label),
  Render: function ButtonRender({ block, lock }) {
    const rt = useRuntime();
    const p = block.props;
    const width = bool(p.fullWidth) ? "w-full" : "";

    if (!lock.unlocked) {
      const progress = lock.total > 0 && lock.remaining !== null ? 1 - lock.remaining / lock.total : 0;
      const label = block.unlock?.lockedLabel || str(p.label);
      return (
        <button
          type="button"
          disabled
          aria-disabled="true"
          className={`${buttonShape} ${width} relative overflow-hidden bg-[color-mix(in_srgb,var(--fb-text)_14%,var(--fb-bg))] text-[var(--fb-text)]`}
        >
          {/* The bar fills as the timer runs down. */}
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--fb-accent)_45%,transparent)] transition-[width] duration-300 ease-linear"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
          <span className="relative flex items-center gap-2">
            <Lock className="size-4" aria-hidden />
            {label}
            {lock.remaining !== null && lock.remaining > 0 && (
              <span className="tabular-nums opacity-80">{formatSeconds(lock.remaining)}</span>
            )}
          </span>
        </button>
      );
    }

    const onClick = () => runAction(rt, block.id, p);

    return (
      <button type="button" onClick={onClick} className={`${themedButton} ${width} fb-unlock-in`}>
        {str(p.label, "Continue")}
      </button>
    );
  },
};
