import { ClipboardList as Icon } from "lucide-react";
import { useEffect, useId, useState, useTransition } from "react";
import { SurveyForm } from "@/app/s/[id]/SurveyForm";
import { askSurvey, sendAnswers, useDrafts, useLoaded } from "@/runtime/fanApi";
import { askToJoin, useRuntime } from "@/runtime/context";
import { choices, oneTap, type Question, type Sent } from "@/lib/surveys/survey";
import type { BlockDef } from "../types";
import { bool, buttonShape, Placeholder, premiumButton, str } from "../shared";

// A survey on the page itself, usually the one straight after joining. The fan is
// already known, so they only pick answers. Fans who've done it go straight on.

// One question, one press: the buttons are the answers.
function OneTap({ q, thanks, note, send, onDone }: { q: Question; thanks: string; note?: string; send: (answer: string) => Promise<Sent>; onDone?: () => void }) {
  const id = useId();
  const [picked, setPicked] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, go] = useTransition();
  const options = choices(q);
  const press = (o: string) => {
    if (busy) return;
    setPicked(o);
    setError("");
    go(async () => {
      const sent = await send(o);
      if (!sent.ok) return setError(sent.error);
      if (onDone) onDone();
      else setDone(true);
    });
  };
  if (done) return <p role="status" className="text-center text-lg whitespace-pre-line">{thanks.trim() || "Thank you."}</p>;
  return (
    <div role="group" aria-labelledby={id} className="text-center">
      <p id={id} className="text-2xl font-bold text-balance [font-family:var(--fb-heading-font)]">{q.text}</p>
      {q.help && <p className="mt-2 text-[var(--fb-muted)]">{q.help}</p>}
      <div className={`mt-5 grid gap-3 ${options.length === 2 ? "grid-cols-2" : ""}`}>
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-disabled={busy || undefined}
            onClick={() => press(o)}
            className={`${buttonShape} min-h-14 border bg-[var(--fb-surface)] px-3 break-words hover:border-[var(--fb-accent)] active:scale-[0.98] ${busy && picked === o ? "border-[var(--fb-accent)]" : "border-[color-mix(in_srgb,var(--fb-text)_35%,transparent)]"} ${busy && picked !== o ? "opacity-50" : ""}`}
          >
            {o}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-4 text-sm font-medium">{error}</p>}
      {note && <p className="mt-4 text-sm text-[var(--fb-muted)]">{note}</p>}
    </div>
  );
}

const quietLink = "mx-auto mt-4 block px-3 py-2 text-sm text-[var(--fb-muted)] underline underline-offset-4";

export const survey: BlockDef = {
  type: "survey",
  label: "Survey",
  icon: Icon,
  group: "Action",
  styleDefaults: { width: "narrow" },
  defaults: () => ({ survey: "", after: "", skip: true }),
  fields: [
    { key: "survey", label: "Which survey", kind: "own", what: "survey", help: "A survey with one pick-one question shows as buttons, and one press answers it." },
    { key: "after", label: "Then go to", kind: "step", help: "Leave it empty to show your thank-you on this page. Fans who've already answered go straight there, unless it's one question shown as buttons." },
    { key: "skip", label: "Let fans skip it", kind: "toggle", onIfUnset: true, help: "Adds a small \"Skip the questions\" link.", showIf: (p) => !!str(p.after) },
  ],
  summary: () => "",
  Render: function SurveyRender({ block }) {
    const rt = useRuntime();
    const p = block.props;
    const id = str(p.survey);
    const live = rt.mode === "live";
    const drafts = useDrafts();
    const fan = rt.fan;
    // The public page waits until it knows who this is, so an answered survey never flashes up.
    const [got, retry] = useLoaded(id, live && !rt.isPreview ? (fan.knowing ? undefined : fan.key) : null, drafts?.surveys[id], askSurvey);

    const after = rt.funnel.steps.some((s) => s.id === p.after) && p.after !== rt.step.id ? str(p.after) : "";
    const known = !!fan.key || (rt.isPreview && rt.state.joined);
    const answered = fan.surveys.includes(id);
    const shut = got.state === "gone" || (got.state === "here" && (got.it.closed || !got.it.questions.length));
    // Nothing for them here: they've done it, or it's finished.
    // One tap sits under a song or video, so nobody is moved on before they've played it.
    // Until it has loaded we can't tell which kind it is, so nobody moves yet.
    const tap = got.state === "here" ? oneTap(got.it) : null;
    const loaded = got.state === "here" || got.state === "gone";
    const goOn = live && loaded && !tap && known && !!after && !fan.knowing && (answered || shut);
    const { goToStep } = rt;
    useEffect(() => {
      if (goOn) goToStep(after, true);
    }, [goOn, after, goToStep]);

    if (!live) {
      if (got.state === "loading") return <Placeholder>Loading your survey…</Placeholder>;
      if (shut || got.state === "failed") return <Placeholder>{!id ? "Pick a survey on the right, and it shows here." : got.state === "failed" ? "Your survey didn't load. Check your internet." : got.state === "gone" ? "That survey has been deleted. Pick another one on the right." : got.it.closed ? "This survey is closed, so fans go straight past it." : "This survey has no finished questions yet."}</Placeholder>;
    }
    if (live && (goOn || fan.knowing || !rt.state.startedAt || got.state === "loading")) return <div className="min-h-80" aria-busy="true" />;
    if (got.state === "failed") {
      return (
        <div className="text-center">
          <p>That didn&apos;t load. Check your internet.</p>
          <button type="button" onClick={retry} className={`${premiumButton} mt-5`}>
            Try again
          </button>
          {known && after && (
            <button type="button" onClick={() => goToStep(after)} className={quietLink}>
              Carry on
            </button>
          )}
        </div>
      );
    }
    if (tap && got.state === "here" && (!shut || after)) {
      const it = got.it;
      const saves = live && !rt.isPreview && !!fan.key && !it.closed;
      return (
        <OneTap
          q={tap}
          thanks={it.thanks}
          note={live && rt.isPreview ? "Preview: nothing is saved." : undefined}
          send={async (answer) => {
            if (!live) return { ok: false, error: "" };
            if (saves && fan.key) {
              const sent = await sendAnswers(id, fan.key, { [tap.id]: [answer] });
              if (!sent.ok) return sent;
              rt.did("surveys", id);
            }
            // Counted in the stats either way, so people who haven't joined are heard too.
            rt.click(block.id, answer);
            return { ok: true };
          }}
          onDone={live && after ? () => goToStep(after) : undefined}
        />
      );
    }
    if (got.state !== "here" || shut) return live ? <p className="text-center text-[var(--fb-muted)]">This has finished. Thanks for having a look.</p> : null;
    if (live && !known) {
      return (
        <div className="text-center">
          <p className="text-2xl font-bold text-balance [font-family:var(--fb-heading-font)]">{got.it.title}</p>
          <p className="mt-3 text-[var(--fb-muted)]">Join first, so {got.it.artist || "they"} know{got.it.artist ? "s" : ""} who the answers are from.</p>
          <button type="button" onClick={() => askToJoin(rt)} className={`${premiumButton} mt-6`}>
            Join
          </button>
        </div>
      );
    }
    const key = fan.key;
    return (
      <div className="text-left">
        <SurveyForm
          survey={got.it}
          artist=""
          already={answered}
          decided={got.it.decided}
          note={live && rt.isPreview ? "Preview: nothing is saved." : undefined}
          send={
            live && key && !rt.isPreview
              ? async (given) => {
                  const sent = await sendAnswers(id, key, given);
                  if (sent.ok) {
                    rt.click(block.id, "Answered the survey");
                    if (!after) rt.did("surveys", id);
                  }
                  return sent;
                }
              : null
          }
          onDone={live && after ? () => { rt.did("surveys", id); goToStep(after); } : undefined}
        />
        {live && after && (p.skip === undefined || bool(p.skip)) && !answered && (
          <button type="button" onClick={() => goToStep(after)} className={quietLink}>
            Skip the questions
          </button>
        )}
      </div>
    );
  },
};
