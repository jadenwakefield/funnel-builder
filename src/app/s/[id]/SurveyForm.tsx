"use client";

import * as Checkbox from "@radix-ui/react-checkbox";
import * as RadioGroup from "@radix-ui/react-radio-group";
import { ArrowLeft, Check } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { premiumButton, themedInput } from "@/blocks/shared";
import { checkAnswer, checkAnswers, choices, LONGEST_ANSWER, MONTHS, type Question, type Sent, type Survey } from "@/lib/surveys/survey";

// One question at a time, with a bar showing how far they've got. The fan's
// page, the survey block on a funnel page and the preview in the builder all draw this. `send` is null in a
// preview or a test: it looks the same and saves nothing.

type Props = {
  survey: Survey; // only finished questions
  artist: string;
  start?: number;
  already?: boolean;
  decided?: boolean; // an application that's had its yes or no
  onDone?: () => void; // a funnel page can go on to its next page instead of saying thanks
  note?: string;
  send: ((given: Record<string, string[]>) => Promise<Sent>) | null;
};

const muted = "text-[var(--fb-muted)]";
const option =
  "flex min-h-13 w-full items-center gap-3 rounded-[var(--fb-radius)] border border-[color-mix(in_srgb,var(--fb-text)_22%,transparent)] bg-[var(--fb-surface)] px-4 py-3 text-left text-base transition outline-none hover:border-[color-mix(in_srgb,var(--fb-text)_45%,transparent)] focus-visible:ring-2 focus-visible:ring-[var(--fb-accent)] data-[state=checked]:border-[var(--fb-accent)] data-[state=checked]:bg-[color-mix(in_srgb,var(--fb-accent)_14%,var(--fb-surface))]";
const box = "flex size-5 shrink-0 items-center justify-center border border-[color-mix(in_srgb,var(--fb-text)_45%,transparent)] group-data-[state=checked]:border-[var(--fb-accent)] group-data-[state=checked]:bg-[var(--fb-accent)] text-[var(--fb-accent-text)]";

export function SurveyForm({ survey, artist, start = 0, already = false, decided = false, note, send, onDone }: Props) {
  const { questions } = survey;
  const applying = survey.purpose === "application";
  const [at, setAt] = useState(start);
  const [given, setGiven] = useState<Record<string, string[]>>({});
  const [error, setError] = useState("");
  const [stage, setStage] = useState<"already" | "asking" | "done">(already ? "already" : "asking");
  const [busy, go] = useTransition();
  const top = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const id = useId();

  // Each new screen starts at its heading, for screen readers and keyboards.
  useEffect(() => {
    if (moved.current) top.current?.focus();
  }, [at, stage]);

  const place = Math.max(0, Math.min(at, questions.length - 1));
  const q = questions[place];
  const last = place === questions.length - 1;

  const move = (to: number) => {
    moved.current = true;
    setError("");
    setAt(to);
  };
  const show = (next: typeof stage) => {
    moved.current = true;
    setError("");
    setStage(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const r = checkAnswer(q, given[q.id]);
    if ("error" in r) return setError(r.error);
    if (!last) return move(place + 1);
    const all = Object.fromEntries(questions.map((x) => [x.id, given[x.id] ?? []]));
    const checked = checkAnswers(questions, all);
    if ("error" in checked) return setError(checked.error);
    const finish = () => (onDone ? onDone() : show("done"));
    if (!send) return finish();
    go(async () => {
      const sent = await send(all).catch((): Sent => ({ ok: false, error: "That didn't send. Check your internet and try again." }));
      if (sent.ok) finish();
      else setError(sent.error);
    });
  };

  const gift = survey.link_label.trim() && survey.link_url && (
    <a href={survey.link_url} target="_blank" rel="noopener" className={`${premiumButton} mt-6`}>
      {survey.link_label}
    </a>
  );
  const small = note && <p className={`mt-6 text-center text-sm ${muted}`}>{note}</p>;

  if (stage === "already") {
    return (
      <div className="text-center">
        <h1 ref={top} tabIndex={-1} className="text-2xl font-bold outline-none">
          {decided ? "You've had a reply to this one" : applying ? "You've applied" : "You've answered this one"}
        </h1>
        <p className={`mt-2 ${muted}`}>{decided ? "Check your email for it." : "Your answers are saved. If something has changed, you can answer again and the new ones replace them."}</p>
        {gift}
        {!decided && (
          <button type="button" onClick={() => show("asking")} className={gift ? `mt-5 px-3 py-2 underline underline-offset-4 ${muted}` : `${premiumButton} mt-6`}>
            Answer again
          </button>
        )}
      </div>
    );
  }

  if (stage === "done") {
    return (
      <div className="text-center" role="status">
        <span className="fb-pop mx-auto flex size-16 items-center justify-center rounded-full border border-[var(--fb-accent)] text-[var(--fb-accent)]">
          <Check className="size-8" aria-hidden />
        </span>
        <h1 ref={top} tabIndex={-1} className="mt-5 text-lg leading-relaxed whitespace-pre-line outline-none">
          {survey.thanks.trim() || "Thank you."}
        </h1>
        {gift}
        {small}
      </div>
    );
  }

  const value = given[q.id] ?? [];
  const put = (v: string[]) => {
    setGiven({ ...given, [q.id]: v });
    setError("");
  };
  const empty = !value.some((v) => v.trim());

  return (
    <form onSubmit={submit} noValidate>
      {place === 0 ? (
        <header className="mb-8 text-center">
          {artist && <p className={`text-sm font-medium ${muted}`}>{artist}</p>}
          <h1 className="mt-1 text-3xl leading-tight font-bold text-balance [font-family:var(--fb-heading-font)]">{survey.title}</h1>
          {applying && survey.price?.trim() && <p className="mt-3 text-xl font-semibold text-[var(--fb-accent)]">{survey.price}</p>}
          {survey.intro.trim() && <p className={`mt-3 leading-relaxed whitespace-pre-line ${muted}`}>{survey.intro}</p>}
        </header>
      ) : (
        <h1 className="sr-only">{survey.title}</h1>
      )}

      <div className={`mb-6 flex items-center gap-3 text-sm tabular-nums ${muted}`}>
        <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--fb-text)_14%,transparent)]">
          <span className="block h-full rounded-full bg-[var(--fb-accent)] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${((place + 1) / questions.length) * 100}%` }} />
        </span>
        <span>
          <span className="sr-only">Question </span>
          {place + 1} of {questions.length}
        </span>
      </div>

      <h2 ref={top} id={`${id}q`} tabIndex={-1} className="text-xl leading-snug font-semibold break-words outline-none">
        {q.text}
      </h2>
      {q.help && (
        <p id={`${id}h`} className={`mt-1.5 text-[15px] leading-relaxed whitespace-pre-line ${muted}`}>
          {q.help}
        </p>
      )}
      <div className="mt-5">
        <Input key={q.id} q={q} value={value} put={put} label={`${id}q`} about={[q.help && `${id}h`, error && `${id}e`].filter(Boolean).join(" ") || undefined} wrong={!!error} />
      </div>

      {error && (
        <p id={`${id}e`} role="alert" className="mt-4 rounded-[var(--fb-radius)] bg-[rgb(248_113_113/0.14)] px-3 py-2 text-sm font-medium">
          {error}
        </p>
      )}

      <div className="mt-7 flex items-center gap-3">
        {place > 0 && (
          <button type="button" disabled={busy} onClick={() => move(place - 1)} aria-label="Back" className="flex size-14 shrink-0 items-center justify-center rounded-full border border-[color-mix(in_srgb,var(--fb-text)_25%,transparent)] hover:bg-[color-mix(in_srgb,var(--fb-text)_8%,transparent)]">
            <ArrowLeft className="size-5" aria-hidden />
          </button>
        )}
        <button type="submit" disabled={busy} className={premiumButton}>
          {busy ? "Sending…" : last ? (applying ? "Send my application" : "Send my answers") : empty && !q.must ? "Skip" : "Next"}
        </button>
      </div>
      {small}
    </form>
  );
}

function Input({ q, value, put, label, about, wrong }: { q: Question; value: string[]; put: (v: string[]) => void; label: string; about?: string; wrong: boolean }) {
  const aria = { "aria-labelledby": label, "aria-describedby": about, "aria-invalid": wrong || undefined, "aria-required": q.must || undefined };
  if (q.kind === "one" || q.kind === "yesno") {
    return (
      <RadioGroup.Root value={value[0] ?? ""} onValueChange={(v) => put([v])} className="space-y-2.5" aria-labelledby={label} aria-describedby={about} required={q.must}>
        {choices(q).map((o) => (
          <RadioGroup.Item key={o} value={o} className={`group ${option}`}>
            <span aria-hidden className={`${box} rounded-full`}>
              <RadioGroup.Indicator className="size-2 rounded-full bg-current" />
            </span>
            <span className="min-w-0 break-words">{o}</span>
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    );
  }
  if (q.kind === "many") {
    return (
      <div role="group" aria-labelledby={label} aria-describedby={about} className="space-y-2.5">
        <p className={`text-sm ${muted}`}>Pick as many as you like.</p>
        {choices(q).map((o) => (
          <Checkbox.Root key={o} checked={value.includes(o)} onCheckedChange={(on) => put(on === true ? [...value, o] : value.filter((v) => v !== o))} className={`group ${option}`}>
            <span aria-hidden className={`${box} rounded-md`}>
              <Checkbox.Indicator>
                <Check className="size-3.5" strokeWidth={3} />
              </Checkbox.Indicator>
            </span>
            <span className="min-w-0 break-words">{o}</span>
          </Checkbox.Root>
        ))}
      </div>
    );
  }
  if (q.kind === "birthday") {
    const [day = "", month = ""] = (value[0] ?? "").split(" ");
    const set = (d: string, m: string) => put(d || m ? [`${d} ${m}`] : []);
    return (
      <div role="group" aria-labelledby={label} aria-describedby={about} className="grid grid-cols-[1fr_2fr] gap-3">
        <select value={day} onChange={(e) => set(e.target.value, month)} aria-label="Day" autoComplete="bday-day" className={themedInput}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i}>{i + 1}</option>
          ))}
        </select>
        <select value={month} onChange={(e) => set(day, e.target.value)} aria-label="Month" className={themedInput}>
          <option value="">Month</option>
          {MONTHS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>
    );
  }
  if (q.kind === "city") return <input value={value[0] ?? ""} onChange={(e) => put([e.target.value])} maxLength={80} autoComplete="address-level2" autoCapitalize="words" enterKeyHint="next" className={themedInput} {...aria} />;
  return <textarea value={value[0] ?? ""} onChange={(e) => put([e.target.value])} maxLength={LONGEST_ANSWER} rows={3} className={themedInput} {...aria} />;
}
