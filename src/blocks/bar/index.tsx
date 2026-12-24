import { useEffect, useState } from "react";
import { PanelBottom as Icon } from "lucide-react";
import { useRuntime } from "@/runtime/context";
import { Overlay } from "@/runtime/Overlay";
import { actionFields, formSpot, joinedSkipTo, runAction } from "../button";
import type { BlockDef } from "../types";
import { str, themedButton } from "../shared";

// A button that stays at the bottom of the screen, so the next step is always
// one tap away on a long page. It gets out of the way while its form or target
// is already on screen.

// Is the form or block this button leads to on screen right now?
function useOnScreen(id: string, on: boolean): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = on && id ? document.getElementById(`fb-${id}`) : null;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => {
      io.disconnect();
      setSeen(false);
    };
  }, [id, on]);
  return seen;
}

function useScrolled(px: number): boolean {
  const [past, setPast] = useState(px === 0);
  useEffect(() => {
    if (px === 0) return;
    const check = () => setPast(window.scrollY > px);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, [px]);
  return past;
}

export const bar: BlockDef = {
  type: "bar",
  label: "Button bar",
  icon: Icon,
  group: "Action",
  handlesLock: true,
  styleDefaults: { width: "full", spaceAbove: "none", spaceBelow: "none" },
  defaults: () => ({ text: "", label: "Get the free download", show: "scroll", action: "form", step: "", url: "", newTab: false, target: "", form: "" }),
  fields: [
    { key: "label", label: "Button label", kind: "text" },
    { key: "text", label: "Words beside it (optional)", kind: "text", placeholder: "Free with your email" },
    ...actionFields,
    {
      key: "show",
      label: "Appears",
      kind: "select",
      options: [
        { value: "scroll", label: "Once they scroll down" },
        { value: "always", label: "Straight away" },
      ],
    },
  ],
  summary: (p) => str(p.label),
  Render: function BarRender({ block, lock }) {
    const rt = useRuntime();
    const p = block.props;
    const live = rt.mode === "live";
    const target = p.action === "form" ? formSpot(rt, str(p.form)) : p.action === "scroll" ? str(p.target) : "";
    const there = useOnScreen(target, live);
    const scrolled = useScrolled(p.show === "always" ? 0 : 320);
    const button = (
      <div className="mx-auto flex w-full max-w-2xl items-center gap-4">
        {str(p.text) && <p className="min-w-0 flex-1 text-sm leading-snug font-medium text-balance">{str(p.text)}</p>}
        <button type="button" onClick={() => runAction(rt, block.id, p)} className={`${themedButton} ${str(p.text) ? "shrink-0" : "w-full"}`}>
          {joinedSkipTo(rt, p) ? "See what's next" : str(p.label, "Continue")}
        </button>
      </div>
    );

    if (!live) {
      return (
        <div className="rounded-[var(--fb-radius)] border-2 border-dashed border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] p-4">
          <p className="mb-3 text-xs font-semibold text-[var(--fb-muted)]">Stays at the bottom of the screen</p>
          {button}
        </div>
      );
    }
    if (!lock.unlocked || !rt.state.startedAt) return null;
    return (
      <>
        {/* Room at the end of the page, so the bar never covers the last words. */}
        <div aria-hidden className="h-20" />
        {scrolled && !there && !rt.openFormId && (
          <Overlay>
            <div className="fb-sheet fixed inset-x-0 bottom-0 z-30 border-t border-[color-mix(in_srgb,var(--fb-text)_12%,transparent)] bg-[color-mix(in_srgb,var(--fb-bg)_88%,transparent)] px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-lg">
              {button}
            </div>
          </Overlay>
        )}
      </>
    );
  },
};
