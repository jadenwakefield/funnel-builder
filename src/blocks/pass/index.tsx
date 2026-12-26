import { IdCard as Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { safeName } from "@/lib/mail/render";
import { askToJoin, onTheList, useRuntime } from "@/runtime/context";
import type { BlockDef } from "../types";
import { premiumButton, str } from "../shared";

// A fan's backstage pass: a card with their own name on it, at the top of a page
// for people on the list. Anybody else gets a button to join.

export const pass: BlockDef = {
  type: "pass",
  label: "Backstage pass",
  icon: Icon,
  group: "Content",
  styleDefaults: { width: "narrow", align: "center" },
  defaults: () => ({ title: "Backstage pass", artist: "", note: "Welcome in. Have a look around.", joinText: "This page is for people on my list. It's free to join.", joinLabel: "Get your pass", only: true }),
  fields: [
    { key: "title", label: "Title", kind: "text" },
    { key: "artist", label: "Your artist name", kind: "text" },
    { key: "note", label: "Line under their name", kind: "textarea", rows: 2 },
    { key: "only", label: "Only for people who've joined", kind: "toggle", onIfUnset: true, help: "Everything under the pass stays hidden until they join." },
    { key: "joinText", label: "What people who haven't joined see", kind: "textarea", rows: 2 },
    { key: "joinLabel", label: "Their button", kind: "text", help: "It takes them to your email form." },
  ],
  summary: (p) => str(p.title) || "Backstage pass",
  Render: function PassRender({ block }) {
    const rt = useRuntime();
    const p = block.props;
    const live = rt.mode === "live";
    const { fan } = rt;
    const known = !live || onTheList(rt);
    const name = live ? safeName(fan.name || rt.state.fan?.name) : "Sam";
    // The month is worked out in the browser, on the fan's own clock.
    const [since, setSince] = useState("");
    useEffect(() => {
      const at = live ? fan.since : new Date().toISOString();
       
      setSince(at ? new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric" }).format(new Date(at)) : "");
    }, [live, fan.since]);

    if (live && (fan.knowing || !rt.state.startedAt)) return <div className="min-h-72" aria-busy="true" />;
    return (
      <div className="relative overflow-hidden rounded-[1.75rem] bg-[linear-gradient(160deg,color-mix(in_srgb,var(--fb-accent)_75%,transparent),color-mix(in_srgb,var(--fb-accent)_15%,transparent)_45%,color-mix(in_srgb,var(--fb-accent)_50%,transparent))] p-px text-center">
        <div className="rounded-[calc(1.75rem-1px)] bg-[radial-gradient(130%_80%_at_50%_0%,color-mix(in_srgb,var(--fb-accent)_18%,var(--fb-surface)),var(--fb-surface)_70%)] px-6 pt-5 pb-8 text-[var(--fb-text)]">
          {/* The slot a lanyard goes through. */}
          <span aria-hidden className="mx-auto block h-2.5 w-16 rounded-full bg-[var(--fb-bg)] shadow-[inset_0_1px_2px_rgb(0_0_0/0.5)]" />
          <p className="mt-6 text-sm font-semibold text-[var(--fb-accent)]">{str(p.title) || "Backstage pass"}</p>
          {str(p.artist) && <p className="mt-0.5 text-sm text-[var(--fb-muted)]">{str(p.artist)}</p>}
          {known ? (
            <>
              <h1 className="mt-4 text-4xl leading-tight font-bold break-words text-balance [font-family:var(--fb-heading-font)]">{name || "You're in"}</h1>
              {since && <p className="mt-2 text-sm text-[var(--fb-muted)]">Joined {since}</p>}
              {str(p.note) && <p className="mt-4 leading-relaxed text-balance whitespace-pre-line">{str(p.note)}</p>}
              {live && name && (
                <button type="button" onClick={rt.forget} className="mt-4 text-xs text-[var(--fb-muted)] underline underline-offset-4">
                  Not {name}?
                </button>
              )}
            </>
          ) : (
            <>
              <p className="mt-5 leading-relaxed text-balance whitespace-pre-line">{str(p.joinText)}</p>
              <button type="button" onClick={() => askToJoin(rt)} className={`${premiumButton} mt-6`}>
                {str(p.joinLabel) || "Get your pass"}
              </button>
            </>
          )}
        </div>
      </div>
    );
  },
};
