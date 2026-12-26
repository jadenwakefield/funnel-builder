import { Headphones as Icon } from "lucide-react";
import { partyUrl } from "@/lib/events/event";
import { APP_URL } from "@/lib/site";
import { askToJoin, useRuntime } from "@/runtime/context";
import { askParty, useDrafts, useLoaded } from "@/runtime/fanApi";
import type { BlockDef } from "../types";
import { Placeholder, str } from "../shared";
import { PartyCard } from "./PartyCard";

// A listening party on a funnel page. Somebody on the list saves a spot with one
// press. Anybody else is taken to the form, and joining on this page saves their
// spot too (/api/join).

export const party: BlockDef = {
  type: "party",
  label: "Listening party",
  icon: Icon,
  group: "Action",
  styleDefaults: { width: "narrow", align: "center" },
  defaults: () => ({ party: "" }),
  fields: [{ key: "party", label: "Which party", kind: "own", what: "party", help: "Keep an email form on this page. Fans who join here get a spot straight away." }],
  summary: () => "",
  Render: function PartyRender({ block }) {
    const rt = useRuntime();
    const id = str(block.props.party);
    const live = rt.mode === "live";
    const { fan } = rt;
    const drafts = useDrafts();
    const [got, retry] = useLoaded(id, null, drafts?.parties[id], askParty);

    if (!live) {
      if (got.state === "loading") return <Placeholder>Loading your listening party…</Placeholder>;
      if (got.state !== "here") return <Placeholder>{!id ? "Pick a listening party on the right, and it shows here." : got.state === "failed" ? "It didn't load. Check your internet." : "That party has been deleted. Pick another one on the right."}</Placeholder>;
    }
    if (got.state === "loading" || (live && fan.knowing)) return <div className="min-h-72" aria-busy="true" />;
    if (got.state === "failed") {
      return (
        <p className="text-center">
          That didn&apos;t load.{" "}
          <button type="button" onClick={retry} className="underline underline-offset-4">
            Try again
          </button>
        </p>
      );
    }
    if (got.state !== "here") return null;
    return (
      <PartyCard
        id={id}
        party={got.it}
        fanKey={fan.key}
        known={live && (!!fan.key || (rt.isPreview && rt.state.joined))}
        saved={fan.parties.includes(id)}
        live={live}
        preview={live && rt.isPreview}
        link={partyUrl(APP_URL || (typeof window === "undefined" ? "" : window.location.origin), id)}
        onSaved={() => {
          rt.click(block.id, "Saved a spot");
          rt.did("parties", id);
        }}
        onJoin={() => askToJoin(rt)}
      />
    );
  },
};
