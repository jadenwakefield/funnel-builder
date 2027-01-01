"use client";

import { PageHeader } from "@/components/shell/page";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { SurveyForm } from "@/app/s/[id]/SurveyForm";
import type { SurveyRow } from "@/lib/surveys/store";
import { blankQuestion, hasOptions, KINDS, MOST_OPTIONS, MOST_QUESTIONS, problemWith, ready, whatsWrong, type Kind, type Question, type Survey } from "@/lib/surveys/survey";
import type { Theme } from "@/lib/types";
import { themeVars } from "@/runtime/theme";
import { deleteSurvey, emailSurvey, saveSurvey, setClosed } from "../actions";

// Write the questions, see them as fans will, then email them. It saves by
// itself a moment after you stop typing.

const input = "mt-1 w-full rounded-lg border border-input bg-card px-3 py-2 text-base font-normal outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 sm:text-sm";
const main = "rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50";
const quiet = "rounded-lg border border-input bg-card px-4 py-2.5 text-sm font-medium hover:bg-foreground/[0.045]";
const card = "rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-4";
const icon = "rounded-md p-2 text-muted-foreground hover:bg-accent/70 disabled:opacity-30";

export function SurveyEditor({ row, artist, theme }: { row: SurveyRow; artist: string; theme: Theme }) {
  const { id } = row;
  const router = useRouter();
  const [s, setS] = useState<Survey>({ title: row.title, intro: row.intro, questions: row.questions, thanks: row.thanks, link_label: row.link_label, link_url: row.link_url, purpose: row.purpose, price: row.price });
  const applying = row.purpose === "application";
  const word = applying ? "application" : "answer";
  const [openId, setOpenId] = useState<string | null>(row.questions.find(problemWith)?.id ?? null);
  const [saved, setSaved] = useState<"saved" | "saving" | string>("saved");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [busy, start] = useTransition();

  // ---------- saving: a moment after the last change, one save at a time ----------
  const latest = useRef(s);
  const version = useRef(row.version);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<string | null> | null>(null);

  // Saves everything typed so far. Gives back what went wrong, or null.
  const flush = useCallback(async (): Promise<string | null> => {
    clearTimeout(timer.current);
    while (running.current) {
      const wrong = await running.current;
      if (wrong) return wrong;
    }
    const sent = latest.current;
    const job = saveSurvey(id, sent, version.current)
      .catch(() => ({ ok: false as const, error: "That didn't save. Check your internet." }))
      .then((r) => {
        running.current = null;
        if (r.ok) version.current = r.version;
        setSaved(!r.ok ? r.error : latest.current === sent ? "saved" : "saving");
        return r.ok ? null : r.error;
      });
    running.current = job;
    return job;
  }, [id]);

  const change = (patch: Partial<Survey>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setS(next);
    setError("");
    setSaved("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  };
  const ask = (questions: Question[]) => change({ questions });
  const edit = (qid: string, patch: Partial<Question>) => ask(s.questions.map((q) => (q.id === qid ? { ...q, ...patch } : q)));

  // Leaving with words that haven't saved: the browser asks first.
  useEffect(() => {
    if (saved === "saved") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);

  const add = () => {
    const q = blankQuestion();
    ask([...s.questions, q]);
    setOpenId(q.id);
  };
  const email = () => {
    const wrong = whatsWrong(s);
    if (wrong) {
      setOpenId(s.questions.find(problemWith)?.id ?? openId);
      return setError(wrong);
    }
    start(async () => {
      const unsaved = saved === "saved" ? null : await flush();
      if (unsaved) return setError(unsaved);
      const r = await emailSurvey(id).catch(() => ({ ok: false as const, error: "That didn't work. Check your internet and try again." }));
      if (r.ok) router.push(`/emails/${r.email}`);
      else setError(r.error);
    });
  };

  const shown = ready(s.questions);
  const looking = Math.max(0, shown.findIndex((q) => q.id === openId));

  return (
    <>
      <PageHeader title={s.title.trim() || "New survey"} back={{ href: "/surveys", label: "Surveys" }} actions={<span aria-live="polite" className={`text-xs ${saved === "saved" || saved === "saving" ? "text-muted-foreground" : "text-destructive"}`}>
          {saved === "saved" ? "Saved" : saved === "saving" ? "Saving…" : saved}
        </span>} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px] xl:gap-10">
        <div className="space-y-4">
          <section className={card}>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy || row.closed} onClick={email} className={main}>
                {busy ? "One moment…" : "Email it to your fans"}
              </button>
              <Link href={`/surveys/${id}/answers`} className={quiet}>
                {row.answers === 0 ? `No ${word}s yet` : `See ${row.answers.toLocaleString("en-AU")} ${word}${row.answers === 1 ? "" : "s"}`}
              </Link>
              <a href={`/s/${id}?test=1`} target="_blank" rel="noopener" className={`${quiet} lg:hidden`}>
                Try it
              </a>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              {row.closed ? "This is closed, so fans can't answer it." : "This writes an email with a button to it. You check it before anything is sent. To put it on a funnel page, add the Survey block there."}
            </p>
            {error && (
              <p role="alert" className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </section>

          <section className={`${card} space-y-4`}>
            <label className="block text-sm font-medium">
              {applying ? "What they're applying for" : "Name of your survey"}
              <input value={s.title} onChange={(e) => change({ title: e.target.value })} maxLength={100} placeholder="Tell me about you" className={input} />
              <span className="mt-1 block text-xs font-normal text-muted-foreground">Fans see this at the top.</span>
            </label>
            <label className="block text-sm font-medium">
              A line or two under it (optional)
              <textarea value={s.intro} onChange={(e) => change({ intro: e.target.value })} maxLength={1000} rows={2} className={input} />
            </label>
            {applying && (
              <label className="block text-sm font-medium">
                Your starting price
                <input value={s.price ?? ""} onChange={(e) => change({ price: e.target.value })} maxLength={60} placeholder="From $500" className={input} />
                <span className="mt-1 block text-xs font-normal text-muted-foreground">Fans see this before the first question, so everyone who applies already knows it.</span>
              </label>
            )}
          </section>

          <section aria-label="Questions">
            {row.answers > 0 && <p className="mb-3 rounded-md bg-warn/12 px-3 py-2 text-sm text-foreground">Fans see changes straight away. Answers you already have don&apos;t change.</p>}
            <Questions questions={s.questions} openId={openId} onOpen={(q) => setOpenId(openId === q ? null : q)} onMove={(from, to) => ask(arrayMove(s.questions, from, to))} onEdit={edit} onDelete={(q) => ask(s.questions.filter((x) => x.id !== q))} />
            <button
              type="button"
              onClick={add}
              disabled={s.questions.length >= MOST_QUESTIONS}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-input px-4 py-3 text-sm font-semibold text-foreground/85 hover:border-foreground/40 hover:text-foreground disabled:opacity-50"
            >
              <Plus className="size-4" aria-hidden /> Add a question
            </button>
          </section>

          <section className={`${card} space-y-4`}>
            <label className="block text-sm font-medium">
              After they answer
              <textarea value={s.thanks} onChange={(e) => change({ thanks: e.target.value })} maxLength={1000} rows={2} className={input} />
            </label>
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-2 text-sm text-muted-foreground">Want to give them something for it? Add a link. They get it once they&apos;ve answered.</legend>
              <label className="block text-sm font-medium">
                Button (optional)
                <input value={s.link_label} onChange={(e) => change({ link_label: e.target.value })} maxLength={40} placeholder="Get your gift" className={input} />
              </label>
              <label className="block text-sm font-medium">
                Where it goes
                <input value={s.link_url} onChange={(e) => change({ link_url: e.target.value })} maxLength={2000} inputMode="url" placeholder="https://…" className={input} />
              </label>
            </fieldset>
          </section>

          <section className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy} onClick={() => start(() => setClosed(id, !row.closed))} className={quiet}>
              {row.closed ? "Open it again" : applying ? "Stop taking applications" : "Close this survey"}
            </button>
            <span className="flex-1" />
            {deleting ? (
              <span role="alertdialog" aria-label="Delete this survey?" className="flex flex-wrap items-center gap-2 text-sm">
                {row.answers > 0 ? `Delete it and its ${row.answers.toLocaleString("en-AU")} ${word}${row.answers === 1 ? "" : "s"} for good?` : "Delete it?"}
                <button
                  type="button"
                  autoFocus
                  disabled={busy}
                  onClick={() => {
                    clearTimeout(timer.current);
                    setSaved("saved");
                    start(() => deleteSurvey(id));
                  }}
                  className="rounded-lg bg-destructive px-3 py-2 font-semibold text-background hover:bg-destructive/90"
                >
                  Yes
                </button>
                <button type="button" onClick={() => setDeleting(false)} className="rounded-lg px-3 py-2 hover:bg-accent">
                  No
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setDeleting(true)} className="rounded-lg px-3 py-2 text-sm text-destructive hover:bg-destructive/10">
                Delete
              </button>
            )}
          </section>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-4">
            <p className="mb-2 text-sm font-medium text-muted-foreground">What fans see. Try it, nothing is saved.</p>
            <div style={{ ...themeVars(theme), fontFamily: "var(--fb-body-font)" }} className="max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl bg-[var(--fb-bg)] px-5 py-8 text-[var(--fb-text)]">
              {shown.length ? <SurveyForm key={looking} start={looking} survey={{ ...s, questions: shown }} artist={artist} send={null} /> : <p className="text-center text-sm text-[var(--fb-muted)]">Write a question and it shows here.</p>}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Fans see it in the colours of the funnel they joined.</p>
          </div>
        </aside>
      </div>
    </>
  );
}

// ---------- the questions --------------------------------------------------------------

type ListProps = {
  questions: Question[];
  openId: string | null;
  onOpen: (id: string) => void;
  onMove: (from: number, to: number) => void;
  onEdit: (id: string, patch: Partial<Question>) => void;
  onDelete: (id: string) => void;
};

function Questions({ questions, openId, onOpen, onMove, onEdit, onDelete }: ListProps) {
  // Same id on the server and in the browser, so dnd-kit's aria ids match.
  const dndId = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const place = (id: unknown) => questions.findIndex((q) => q.id === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up question ${place(active.id)}. Use the arrow keys to move it, space to drop it, escape to cancel.`,
    onDragOver: ({ over }) => (over ? `Now at place ${place(over.id)} of ${questions.length}.` : undefined),
    onDragEnd: ({ over }) => (over ? `Dropped at place ${place(over.id)} of ${questions.length}.` : "Dropped."),
    onDragCancel: () => "Cancelled. Nothing moved.",
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(place(active.id) - 1, place(over.id) - 1);
  };
  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ announcements }}>
      <SortableContext items={questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2">
          {questions.map((q, i) => (
            <Row key={q.id} q={q} number={i + 1} count={questions.length} open={q.id === openId} onOpen={() => onOpen(q.id)} onMove={(by) => onMove(i, i + by)} onEdit={(patch) => onEdit(q.id, patch)} onDelete={() => onDelete(q.id)} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function Row({ q, number, count, open, onOpen, onMove, onEdit, onDelete }: { q: Question; number: number; count: number; open: boolean; onOpen: () => void; onMove: (by: number) => void; onEdit: (patch: Partial<Question>) => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: q.id });
  const problem = problemWith(q);
  const kind = KINDS.find((k) => k.kind === q.kind)!;
  const list = useRef<HTMLUListElement>(null);
  const addOption = () => {
    onEdit({ options: [...q.options, ""] });
    requestAnimationFrame(() => list.current?.querySelector<HTMLInputElement>("li:last-child input")?.focus());
  };
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={`rounded-2xl bg-card ${open ? "ring-2 ring-foreground/50" : "ring-1 ring-foreground/[0.08]"} ${isDragging ? "relative z-10 opacity-80" : ""}`}>
      <div className="flex items-stretch">
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Move question ${number}`}
          title="Drag to move"
          className="flex w-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-l-lg text-muted-foreground hover:bg-foreground/[0.045] hover:text-foreground active:cursor-grabbing"
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 rounded-r-lg py-3 pr-3 text-left hover:bg-foreground/[0.045]">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold break-words">{q.text.trim() || "New question"}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {kind.label}
              {q.must && ", must answer"}
              {problem && <span className="ml-1.5 rounded-full bg-warn/12 px-1.5 py-0.5 text-foreground">Not finished</span>}
            </span>
          </span>
          <ChevronDown className={`size-4 shrink-0 text-muted-foreground ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>
      {open && (
        <div className="space-y-4 border-t p-4">
          <label className="block text-sm font-medium">
            Question
            <textarea value={q.text} onChange={(e) => onEdit({ text: e.target.value.replace(/\n/g, " ") })} maxLength={200} rows={2} className={input} />
          </label>
          <label className="block text-sm font-medium">
            How they answer
            <select
              value={q.kind}
              onChange={(e) => {
                const to = e.target.value as Kind;
                onEdit({ kind: to, options: hasOptions(to) && q.options.length < 2 ? ["", ""] : q.options });
              }}
              className={input}
            >
              {KINDS.map((k) => (
                <option key={k.kind} value={k.kind}>
                  {k.label}
                </option>
              ))}
            </select>
            {kind.hint && <span className="mt-1 block text-xs font-normal text-muted-foreground">{kind.hint}</span>}
          </label>
          {hasOptions(q.kind) && (
            <fieldset>
              <legend className="text-sm font-medium">Answers to choose from</legend>
              <ul ref={list} className="mt-1 space-y-2">
                {q.options.map((o, i) => (
                  <li key={i} className="flex items-center gap-1">
                    <input
                      value={o}
                      onChange={(e) => onEdit({ options: q.options.map((x, j) => (j === i ? e.target.value : x)) })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && q.options.length < MOST_OPTIONS) {
                          e.preventDefault();
                          addOption();
                        }
                      }}
                      maxLength={100}
                      aria-label={`Answer ${i + 1}`}
                      className={input.replace("mt-1 ", "")}
                    />
                    <button type="button" disabled={q.options.length <= 2} onClick={() => onEdit({ options: q.options.filter((_, j) => j !== i) })} aria-label={`Take out answer ${i + 1}`} className={icon}>
                      <X className="size-4" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              {q.options.length < MOST_OPTIONS && (
                <button type="button" onClick={addOption} className="mt-2 rounded-md px-2 py-1.5 text-sm font-medium text-foreground hover:bg-foreground/[0.045]">
                  + Add an answer
                </button>
              )}
            </fieldset>
          )}
          <label className="block text-sm font-medium">
            A line under the question (optional)
            <input value={q.help} onChange={(e) => onEdit({ help: e.target.value })} maxLength={300} className={input} />
          </label>
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" checked={q.must} onChange={(e) => onEdit({ must: e.target.checked })} className="size-4 accent-foreground" />
            They have to answer this one
          </label>
          {problem && (
            <p className="rounded-md bg-warn/12 px-3 py-2 text-sm text-foreground">
              <strong className="font-semibold">Still to do.</strong> {problem} Fans don&apos;t see this question until then.
            </p>
          )}
          <div className="flex items-center gap-1">
            <button type="button" disabled={number === 1} onClick={() => onMove(-1)} aria-label="Move up" title="Move up" className={icon}>
              <ArrowUp className="size-4" aria-hidden />
            </button>
            <button type="button" disabled={number === count} onClick={() => onMove(1)} aria-label="Move down" title="Move down" className={icon}>
              <ArrowDown className="size-4" aria-hidden />
            </button>
            <span className="flex-1" />
            <button type="button" onClick={onDelete} className="rounded-lg px-3 py-2 text-sm text-destructive hover:bg-destructive/10">
              Delete question
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
