"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, ChevronLeft, GripVertical, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { Preview } from "@/app/(app)/emails/[id]/Preview";
import { SurveyPicker } from "@/app/(app)/surveys/SurveyPicker";
import { WhoPicker } from "@/app/(app)/surveys/WhoPicker";
import { ImageField } from "@/editor/ImageField";
import { renderMail } from "@/lib/mail/render";
import { asMail, blankEmail, dayOf, days, daysFor, LONGEST_WAIT, moveEmail, outline, problems, problemWith, removeEmail, sameEmails, type SequenceEmail } from "@/lib/mail/sequence";
import type { SenderRow, Sequence } from "@/lib/mail/store";
import type { SurveyLink } from "@/lib/surveys/store";
import { sayAnswer, sayWho, type Asked, type Who } from "@/lib/surveys/who";
import { addFans, goLive, pauseSequence, saveSequence, testEmail, type Result } from "./actions";

// A funnel's email sequence: the list in order, the email being written, and
// how it looks. On a phone the list and the email take turns on the screen.
// It saves by itself; fans only see changes once the artist puts them live.

const input = "mt-1 w-full rounded-lg border border-input bg-card px-3 py-2 text-base font-normal outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 sm:text-sm";
const main = "rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50";
const quiet = "rounded-lg border border-input bg-card px-4 py-2.5 text-sm font-medium hover:bg-foreground/[0.045] disabled:opacity-50";
const card = "rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-4";
const n = (v: number) => v.toLocaleString("en-AU");
const fans = (v: number) => `${n(v)} ${v === 1 ? "fan" : "fans"}`;
const LOST = "That didn't work. Check your internet and try again.";

type Props = {
  funnelId: string;
  funnelName: string;
  sequence: Sequence | null;
  sender: SenderRow | null;
  loginEmail: string;
  canSend: boolean;
  surveys: SurveyLink[];
  asked: Asked[]; // the questions an email can go by
  gift: string;
  welcome: { subject: string; body: string };
  artist: string;
  song: string;
  joinable: "yes" | "not live" | "no form";
};

export function SequenceBuilder({ funnelId, funnelName, sequence, sender, loginEmail, canSend, surveys, asked, gift, welcome, artist, song, joinable }: Props) {
  const [emails, setEmails] = useState<SequenceEmail[]>(sequence?.draft ?? []);
  const [pickedId, setPickedId] = useState<string | null>(emails[0]?.id ?? null);
  const [writing, setWriting] = useState(false); // on a phone: the email is open, not the list
  const [saved, setSaved] = useState<"saved" | "saving" | string>("saved");
  const [note, setNote] = useState<{ where: "top" | "email"; result: Result } | null>(null);
  const [asking, setAsking] = useState<"on" | "add" | null>(null);
  const [busy, start] = useTransition();
  const top = useRef<HTMLDivElement>(null);

  const status = sequence?.status ?? "off";
  const live = sequence?.live ?? [];
  const at = Math.max(0, emails.findIndex((e) => e.id === pickedId));
  const picked = emails[at] as SequenceEmail | undefined;
  const changed = status === "on" && !sameEmails(emails, live);
  const left = problems(emails, asked);
  // "See it as": what one kind of fan gets, by the questions these emails use.
  const [seeAs, setSeeAs] = useState("");
  const kinds = useMemo(() => fanKinds(emails, asked), [emails, asked]);
  const fan = kinds.find((k) => k.key === seeAs)?.who ?? null;

  // ---------- saving: a moment after the last change, one save at a time ----------
  const latest = useRef(emails);
  const version = useRef(sequence?.version ?? 0);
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
    const job = saveSequence(funnelId, sent, version.current)
      .catch(() => ({ ok: false as const, error: "That didn't save. Check your internet." }))
      .then((r) => {
        running.current = null;
        if (r.ok) version.current = r.version;
        setSaved(!r.ok ? r.error : latest.current === sent ? "saved" : "saving");
        return r.ok ? null : r.error;
      });
    running.current = job;
    return job;
  }, [funnelId]);

  const change = (next: SequenceEmail[]) => {
    if (next === emails) return;
    latest.current = next;
    setEmails(next);
    setNote(null);
    setSaved("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  };
  const set = (patch: Partial<SequenceEmail>, id = picked?.id) => change(emails.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  // Leaving with words that haven't saved: the browser asks first.
  useEffect(() => {
    if (saved === "saved") return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [saved]);

  // ---------- buttons ----------
  const run = (where: "top" | "email", job: () => Promise<Result>) =>
    start(async () => {
      const result = await job().catch((): Result => ({ ok: false, error: LOST }));
      setNote(result.ok && !result.message ? null : { where, result });
      setAsking(null);
    });
  const putLive = () =>
    run("top", async () => {
      const wrong = latest.current === emails && saved === "saved" ? null : await flush();
      return wrong ? { ok: false, error: wrong } : goLive(funnelId, version.current);
    });
  const open = (id: string) => {
    setPickedId(id);
    setWriting(true);
    setNote(null);
    // On a phone the email replaces the list, so start at its top.
    if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => top.current?.scrollIntoView());
  };
  const add = () => {
    const email = blankEmail();
    change([...emails, email]);
    open(email.id);
  };
  const remove = (id: string) => {
    const next = removeEmail(emails, id);
    change(next);
    setPickedId(next[Math.max(0, at - 1)]?.id ?? null);
    setWriting(false);
  };
  const begin = (first: SequenceEmail[]) => {
    change(first);
    setPickedId(first[0].id);
  };

  // Why it can't be turned on, whatever the emails say.
  const blocked: ReactNode = !canSend ? (
    "Emails aren't switched on for this builder yet. You can still get everything ready."
  ) : !sender ? (
    <>
      Before fans can get these, <Link href="/emails" className="font-medium underline">set who your emails are from</Link>.
    </>
  ) : sender.paused_at ? (
    "Your emails are paused, so nothing is being sent."
  ) : null;

  const askLive = (then: () => void) => {
    if (left.length) return setNote({ where: "top", result: { ok: false, error: "unfinished" } });
    setNote(null);
    then();
  };

  return (
    <>
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-card px-3">
        <Link href={`/edit/${funnelId}`} aria-label={`Back to ${funnelName}`} className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold">
          Follow-up emails <span className="ml-1.5 font-normal text-muted-foreground">{funnelName}</span>
        </h1>
        {emails.length > 0 && (
          <span aria-live="polite" className={`text-xs ${saved === "saved" || saved === "saving" ? "text-muted-foreground" : "text-destructive"}`}>
            {saved === "saved" ? "Saved" : saved === "saving" ? "Saving…" : saved}
          </span>
        )}
      </header>

      <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-8">
        {emails.length === 0 ? (
          <section className={card}>
            <h2 className="text-lg font-semibold">Send fans a few emails after they join</h2>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">
              Write them once. Each new fan gets the first one straight away, then the rest over the days after. Nothing is sent until you turn it on.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => begin(outline(artist, song, !!gift))} className="rounded-lg border-2 border-foreground/60 p-4 text-left hover:bg-foreground/[0.045]">
                <span className="block font-semibold">Start with six emails</span>
                <span className="mt-1 block text-sm text-muted-foreground">A welcome, three songs and their stories, who you are, and a thank you with your merch. Over two weeks. You fill in the gaps.</span>
              </button>
              <button type="button" onClick={() => begin([blankEmail({ wait: 0, subject: welcome.subject, body: welcome.body })])} className="rounded-lg border border-input p-4 text-left hover:bg-foreground/[0.045]">
                <span className="block font-semibold">Start with your welcome email</span>
                <span className="mt-1 block text-sm text-muted-foreground">The one fans of this funnel get now. Add the others yourself.</span>
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className={`${card} ${writing ? "hidden lg:block" : ""}`}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <div className="min-w-0 flex-1 basis-72">
                  <p className="flex items-center gap-2 font-semibold">
                    <span className={`rounded-full px-2.5 py-0.5 text-sm ${status === "on" ? "bg-ok/12 text-ok" : status === "paused" ? "bg-warn/12 text-foreground" : "bg-secondary text-foreground/85"}`}>
                      {status === "on" ? "On" : status === "paused" ? "Paused" : "Off"}
                    </span>
                  </p>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    {status === "on"
                      ? "Everyone who joins this funnel gets these, starting straight away."
                      : status === "paused"
                        ? "Nobody is being sent these. Turn it back on and fans carry on from where they were. Until then, new fans get your usual welcome email."
                        : "New fans get your usual welcome email. Turn this on and they get these instead."}
                  </p>
                  {sequence && sequence.stats.part_way + sequence.stats.finished + sequence.stats.left > 0 && (
                    <p className="mt-1.5 text-sm tabular-nums">
                      {n(sequence.stats.part_way)} part-way through, {n(sequence.stats.finished)} finished, {n(sequence.stats.left)} left early
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {status === "on" ? (
                    <>
                      <button type="button" disabled={busy || !!blocked} onClick={() => setAsking(asking === "add" ? null : "add")} aria-expanded={asking === "add"} className={quiet}>
                        Add fans
                      </button>
                      <button type="button" disabled={busy} onClick={() => run("top", () => pauseSequence(funnelId))} className={quiet}>
                        Pause
                      </button>
                    </>
                  ) : (
                    asking !== "on" && (
                      <button type="button" disabled={busy || !!blocked} onClick={() => askLive(() => setAsking("on"))} className={main}>
                        {status === "paused" ? "Turn it back on" : "Turn it on"}
                      </button>
                    )
                  )}
                </div>
              </div>

              {blocked && <p className="mt-3 rounded-md bg-warn/12 px-3 py-2 text-sm text-foreground">{blocked}</p>}
              {!blocked && joinable !== "yes" && (
                <p className="mt-3 rounded-md bg-warn/12 px-3 py-2 text-sm text-foreground">
                  {joinable === "not live" ? "This funnel isn't live yet, so nobody can join it. Publish it when you're ready." : "This funnel has no email form, so nobody can join it. Add one in the funnel."}
                </p>
              )}
              {changed && (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md bg-accent p-3">
                  <p className="min-w-0 flex-1 basis-60 text-sm text-foreground">You&apos;ve made changes that fans don&apos;t get yet.</p>
                  <button type="button" disabled={busy || !!blocked} onClick={() => askLive(putLive)} className={main}>
                    {busy ? "One moment…" : "Put changes live"}
                  </button>
                </div>
              )}
              {note?.where === "top" &&
                (!note.result.ok && note.result.error === "unfinished" && left.length ? (
                  <div role="alert" className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    <p className="font-semibold">Finish {left.length === 1 ? "this" : "these"} first:</p>
                    <ul className="mt-1 space-y-1">
                      {left.map((x) => (
                        <li key={x.id}>
                          <button type="button" onClick={() => open(x.id)} className="text-left underline">
                            Email {x.number}
                          </button>
                          : {x.problem}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <Note result={note.result} />
                ))}
              {asking === "on" && (
                <Ask
                  title={status === "paused" ? "Turn it back on?" : "Turn it on?"}
                  yes={status === "paused" ? "Yes, turn it back on" : "Yes, turn it on"}
                  busy={busy}
                  onYes={putLive}
                  onNo={() => setAsking(null)}
                >
                  {status === "paused"
                    ? `Fans who were part-way through carry on, with as long left to wait as before.${sameEmails(emails, live) ? "" : " The changes you've made go live too."}`
                    : `From now on, everyone who joins gets email 1 straight away${emails.length > 1 ? `, then the rest over ${days(Math.max(...dayOf(emails)))}` : ""}. People already on your list don't get it unless you add them.`}
                </Ask>
              )}
              {asking === "add" && sequence && <AddFans live={live} canAdd={sequence.canAdd} busy={busy} onAdd={(id, here) => run("top", () => addFans(funnelId, id, here))} onClose={() => setAsking(null)} />}
            </section>

            <div ref={top} className="grid scroll-mt-2 grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_380px]">
              <div className={`self-start ${writing ? "hidden lg:block" : ""}`}>
                {kinds.length > 0 && (
                  <label className="mb-3 block text-sm font-medium">
                    See it as
                    <select value={fan ? seeAs : ""} onChange={(e) => setSeeAs(e.target.value)} className={input}>
                      <option value="">Every email</option>
                      {kinds.map((k) => (
                        <option key={k.key} value={k.key}>
                          {k.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <EmailList emails={emails} asked={asked} fan={fan} picked={picked?.id} stats={sequence?.stats.steps ?? {}} onOpen={open} onMove={(from, to) => change(moveEmail(emails, from, to))} onWait={(id, wait) => set({ wait }, id)} />
                <button type="button" onClick={add} className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-input px-4 py-3 text-sm font-semibold text-foreground/85 hover:border-foreground/40 hover:text-foreground">
                  <Plus className="size-4" aria-hidden /> Add an email
                </button>
                <details className="mt-3 text-sm text-muted-foreground">
                  <summary className="cursor-pointer py-1 font-medium text-foreground">What if I change things later?</summary>
                  <ul className="mt-1 list-disc space-y-1.5 pl-5">
                    <li>Each fan gets the next email in your list that they haven&apos;t had. Nobody gets the same one twice.</li>
                    <li>New words go to fans who haven&apos;t had that email yet.</li>
                    <li>Delete an email, and fans waiting for it move on to the next.</li>
                    <li>Email 1 only goes to fans the moment they join.</li>
                    <li>An email for certain fans is skipped for everyone else, with its wait. When a fan answers your survey, their next emails change to match.</li>
                    <li>If an email&apos;s button goes to a survey they&apos;ve answered, or a listening party they&apos;ve saved a spot for, they don&apos;t get it.</li>
                    <li>Fans who&apos;ve finished stay finished. To send them a new one, press Add fans and start them at that email.</li>
                    <li>While it&apos;s paused, everyone&apos;s wait stops too. Nobody gets a pile of late emails.</li>
                    <li>Joining again doesn&apos;t start it again.</li>
                  </ul>
                </details>
              </div>

              {picked && (
                <EmailForm
                  key={picked.id}
                  email={picked}
                  number={at + 1}
                  count={emails.length}
                  day={dayOf(emails)[at]}
                  hidden={!writing}
                  set={set}
                  gift={at === 0 ? gift : ""}
                  surveys={surveys}
                  asked={asked}
                  busy={busy}
                  canTest={canSend && !!sender && !sender.paused_at}
                  note={note?.where === "email" ? note.result : null}
                  onBack={() => setWriting(false)}
                  onTest={() => run("email", () => testEmail(funnelId, picked, at === 0))}
                  onMove={(by) => change(moveEmail(emails, at, at + by))}
                  onDelete={() => remove(picked.id)}
                />
              )}
              {picked && (
                <div className={`lg:col-start-2 xl:col-start-3 ${writing ? "" : "hidden lg:block"}`}>
                  <LivePreview email={picked} gift={at === 0 ? gift : ""} sender={sender} artist={artist} loginEmail={loginEmail} />
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

// The kinds of fan these emails tell apart: one for each answer to a question they use.
function fanKinds(emails: SequenceEmail[], asked: Asked[]): { key: string; name: string; who: Who }[] {
  const used = new Set(emails.flatMap((e) => (e.who ? [`${e.who.survey}/${e.who.q}`] : [])));
  return [...used].flatMap((at) => {
    const [survey, id] = at.split("/");
    const q = asked.find((s) => s.id === survey)?.questions.find((x) => x.id === id);
    if (!q) return [];
    return [
      ...q.options.map((o) => ({ key: `${at}/${o}`, name: `A fan who said ${sayAnswer(o, q.text)}`, who: { survey, q: id, any: [o], rest: false } })),
      { key: at, name: `A fan who hasn't answered "${q.text}"`, who: { survey, q: id, any: [], rest: true } },
    ];
  });
}

function Note({ result }: { result: Result }) {
  return (
    <p role={result.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${result.ok ? "bg-ok/12 text-ok" : "bg-destructive/10 text-destructive"}`}>
      {result.ok ? result.message : result.error}
    </p>
  );
}

function Ask({ title, yes, busy, onYes, onNo, children }: { title: string; yes: string; busy: boolean; onYes: () => void; onNo: () => void; children: ReactNode }) {
  return (
    <div role="alertdialog" aria-label={title} className="mt-3 rounded-lg border border-input bg-secondary/50 p-4">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">{children}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" autoFocus disabled={busy} onClick={onYes} className={main}>
          {busy ? "One moment…" : yes}
        </button>
        <button type="button" disabled={busy} onClick={onNo} className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent/70">
          Not yet
        </button>
      </div>
    </div>
  );
}

// The email exactly as fans get it: the same code draws both.
function LivePreview({ email, gift, sender, artist, loginEmail }: { email: SequenceEmail; gift: string; sender: SenderRow | null; artist: string; loginEmail: string }) {
  const from = sender?.from_name ?? (artist || "You");
  const mail = renderMail(asMail(email, gift), { fromName: from, replyTo: sender?.reply_to ?? loginEmail, address: sender?.address }, { name: "Sam", unsubscribeUrl: "#" });
  return <Preview html={mail.html} subject={mail.subject} from={from} />;
}

// ---------- the list ------------------------------------------------------------------

function EmailList({ emails, asked, fan, picked, stats, onOpen, onMove, onWait }: {
  emails: SequenceEmail[];
  asked: Asked[];
  fan: Who | null;
  picked?: string;
  stats: Sequence["stats"]["steps"];
  onOpen: (id: string) => void;
  onMove: (from: number, to: number) => void;
  onWait: (id: string, wait: number) => void;
}) {
  // Same id on the server and in the browser, so dnd-kit's aria ids match.
  const dndId = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const place = (id: unknown) => emails.findIndex((e) => e.id === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up email ${place(active.id)}. Use the arrow keys to move it, space to drop it, escape to cancel.`,
    onDragOver: ({ over }) => (over ? `Now at place ${place(over.id)} of ${emails.length}.` : undefined),
    onDragEnd: ({ over }) => (over ? `Dropped at place ${place(over.id)} of ${emails.length}.` : "Dropped."),
    onDragCancel: () => "Cancelled. Nothing moved.",
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(place(active.id) - 1, place(over.id) - 1);
  };
  const day = fan ? daysFor(emails, fan) : dayOf(emails);
  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ announcements }}>
      <SortableContext items={emails.map((e) => e.id)} strategy={verticalListSortingStrategy}>
        <ol aria-label="Emails in order">
          {emails.map((e, i) => (
            <Row key={e.id} email={e} asked={asked} number={i + 1} day={day[i]} on={e.id === picked} stats={stats[e.id]} onOpen={() => onOpen(e.id)} onWait={(wait) => onWait(e.id, wait)} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function Row({ email, asked, number, day, on, stats, onOpen, onWait }: {
  email: SequenceEmail;
  asked: Asked[];
  number: number;
  day: number | null; // null: the fan being looked at doesn't get it
  on: boolean;
  stats?: { sent: number; delivered: number; left: number };
  onOpen: () => void;
  onWait: (wait: number) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: email.id });
  const problem = problemWith(email, asked);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={isDragging ? "relative z-10 opacity-80" : day === null ? "opacity-50" : ""}>
      {number > 1 && <Wait value={email.wait} number={number} onChange={onWait} />}
      <div className={`flex items-stretch overflow-hidden rounded-2xl bg-card ${on ? "ring-2 ring-foreground/50" : "ring-1 ring-foreground/[0.08]"}`}>
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Move email ${number}`}
          title="Drag to move"
          className="flex w-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-l-lg text-muted-foreground hover:bg-foreground/[0.045] hover:text-foreground active:cursor-grabbing"
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
        <button type="button" onClick={onOpen} aria-current={on || undefined} className="min-w-0 flex-1 rounded-r-lg py-3 pr-3 text-left hover:bg-foreground/[0.045]">
          <span className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Email {number}
              {problem && <span className="ml-1.5 rounded-full bg-warn/12 px-1.5 py-0.5 text-foreground">Not finished</span>}
            </span>
            <span className="shrink-0">{day === null ? "They don't get this" : day === 0 ? "Straight away" : `Day ${day}`}</span>
          </span>
          <span className="mt-0.5 block truncate text-sm font-semibold">{email.subject.trim() || "No subject yet"}</span>
          {email.who && <span className="mt-0.5 block truncate text-xs text-foreground">Only: {sayWho(email.who, asked)}</span>}
          {stats && stats.sent > 0 && (
            <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
              {n(stats.sent)} sent, {n(stats.delivered)} arrived, {n(stats.left)} left after it
            </span>
          )}
        </button>
      </div>
    </li>
  );
}

function Wait({ value, number, onChange }: { value: number; number: number; onChange: (v: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null); // so the box can be empty while they type
  return (
    <label className="flex items-center gap-2 py-1.5 pl-10 text-sm text-muted-foreground">
      <span aria-hidden className="h-6 border-l-2 border-input" />
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={LONGEST_WAIT}
        value={typed ?? value}
        aria-label={`Days to wait before email ${number}`}
        onChange={(e) => {
          setTyped(e.target.value);
          const v = Math.round(Number(e.target.value));
          if (v >= 1 && v <= LONGEST_WAIT) onChange(v);
        }}
        onBlur={() => setTyped(null)}
        className="w-16 rounded-md border border-input bg-card px-2 py-1 text-base text-foreground outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 sm:text-sm"
      />
      {value === 1 ? "day later" : "days later"}
    </label>
  );
}

// ---------- one email ------------------------------------------------------------------

function EmailForm({ email, number, count, day, hidden, set, gift, surveys, asked, busy, canTest, note, onBack, onTest, onMove, onDelete }: {
  email: SequenceEmail;
  number: number;
  count: number;
  day: number;
  hidden: boolean;
  set: (patch: Partial<SequenceEmail>) => void;
  gift: string;
  surveys: SurveyLink[];
  asked: Asked[];
  busy: boolean;
  canTest: boolean;
  note: Result | null;
  onBack: () => void;
  onTest: () => void;
  onMove: (by: number) => void;
  onDelete: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [hasSong] = useState(!!(email.song_title || email.song_url || email.song_cover)); // as opened, so it never shuts while they type
  const problem = problemWith(email, asked);
  const icon = "rounded-md p-2 text-muted-foreground hover:bg-accent/70 disabled:opacity-30";
  return (
    <section aria-label={`Email ${number}`} className={`${card} space-y-4 self-start xl:row-span-2 ${hidden ? "hidden lg:block" : ""}`}>
      <div className="flex items-center gap-1">
        <button type="button" onClick={onBack} className="-ml-2 flex items-center gap-1 rounded-md px-2 py-2 text-sm font-medium text-foreground/85 hover:bg-accent/70 lg:hidden">
          <ChevronLeft className="size-4" aria-hidden /> All emails
        </button>
        <h2 className="flex-1 font-semibold">
          Email {number} <span className="ml-1 font-normal text-muted-foreground">{day === 0 ? "straight away" : `day ${day}`}</span>
        </h2>
        <button type="button" disabled={number === 1} onClick={() => onMove(-1)} aria-label="Move earlier" title="Move earlier" className={icon}>
          <ArrowUp className="size-4" aria-hidden />
        </button>
        <button type="button" disabled={number === count} onClick={() => onMove(1)} aria-label="Move later" title="Move later" className={icon}>
          <ArrowDown className="size-4" aria-hidden />
        </button>
      </div>
      {number === 1 ? <p className="text-sm text-muted-foreground">Everyone who joins gets this one.</p> : <WhoPicker surveys={asked} value={email.who} onChange={(who) => set({ who })} className={input} />}
      <label className="block text-sm font-medium">
        Subject
        <input value={email.subject} onChange={(e) => set({ subject: e.target.value })} maxLength={150} placeholder="The story behind my song" className={input} />
      </label>
      <label className="block text-sm font-medium">
        Your email
        <textarea value={email.body} onChange={(e) => set({ body: e.target.value })} maxLength={20000} rows={14} className={`${input} leading-relaxed`} />
        <span className="mt-1 block text-xs font-normal text-muted-foreground">
          {"{name}"} becomes their first name. **Two stars** make bold. Links work when you paste them in.
        </span>
      </label>
      {gift && <p className="rounded-md bg-secondary/50 px-3 py-2 text-sm text-foreground/85">Your form gives fans a download, so its button is added to this email by itself.</p>}

      <details open={hasSong} className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-semibold">Song (optional)</summary>
        <p className="mt-1 text-xs text-muted-foreground">Shows its cover and a Listen button. Email can&apos;t play music, so the button opens your link.</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Song name
            <input value={email.song_title} onChange={(e) => set({ song_title: e.target.value })} maxLength={120} className={input} />
          </label>
          <label className="block text-sm font-medium">
            Link to listen
            <input value={email.song_url} onChange={(e) => set({ song_url: e.target.value })} maxLength={2000} inputMode="url" placeholder="https://…" className={input} />
          </label>
          <div className="sm:col-span-2">
            <ImageField label="Cover" value={email.song_cover} onChange={(song_cover) => set({ song_cover })} forEmail />
          </div>
        </div>
      </details>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Button</legend>
        <label className="block text-sm font-medium">
          Button (optional)
          <input value={email.button_label} onChange={(e) => set({ button_label: e.target.value })} maxLength={40} placeholder="See the merch" className={input} />
        </label>
        <label className="block text-sm font-medium">
          Where it goes
          <input value={email.button_url} onChange={(e) => set({ button_url: e.target.value })} maxLength={2000} inputMode="url" placeholder="https://…" className={input} />
        </label>
      </fieldset>
      <SurveyPicker surveys={surveys} label={email.button_label} url={email.button_url} onPick={set} className={input} />

      {problem && (
        <p className="rounded-md bg-warn/12 px-3 py-2 text-sm break-words text-foreground">
          <strong className="font-semibold">Still to do.</strong> {problem}
        </p>
      )}
      {note && <Note result={note} />}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !canTest} onClick={onTest} className={quiet}>
          {busy ? "One moment…" : "Send me a test"}
        </button>
        <span className="flex-1" />
        {deleting ? (
          <span role="alertdialog" aria-label="Delete this email?" className="flex items-center gap-2 text-sm">
            Delete it?
            <button type="button" autoFocus onClick={onDelete} className="rounded-lg bg-destructive/15 px-3 py-2 font-semibold text-destructive ring-1 ring-destructive/40 hover:bg-destructive/25">
              Yes
            </button>
            <button type="button" onClick={() => setDeleting(false)} className="rounded-lg px-3 py-2 hover:bg-accent/70">
              No
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setDeleting(true)} className="rounded-lg px-3 py-2 text-sm text-destructive hover:bg-destructive/10">
            Delete
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">The team behind this builder can read the emails you send, to help you and to keep spam out.</p>
    </section>
  );
}

// ---------- adding people already on the list ---------------------------------------------

function AddFans({ live, canAdd, busy, onAdd, onClose }: { live: SequenceEmail[]; canAdd: Sequence["canAdd"]; busy: boolean; onAdd: (id: string, here: boolean) => void; onClose: () => void }) {
  const [here, setHere] = useState(true);
  const [from, setFrom] = useState(live[0]?.id ?? "");
  const can = canAdd[from] ?? { everyone: 0, here: 0 };
  const count = here ? can.here : can.everyone;
  return (
    <div role="group" aria-label="Add fans" className="mt-3 rounded-lg border border-input bg-secondary/50 p-4">
      <p className="font-semibold">Add people already on your list</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Who
          <select value={here ? "here" : "all"} onChange={(e) => setHere(e.target.value === "here")} className={input}>
            <option value="here">Joined from this funnel ({n(can.here)})</option>
            <option value="all">Everyone on your list ({n(can.everyone)})</option>
          </select>
        </label>
        <label className="block text-sm font-medium">
          Start them at
          <select value={from} onChange={(e) => setFrom(e.target.value)} className={input}>
            {live.map((e, i) => (
              <option key={e.id} value={e.id}>
                Email {i + 1}: {e.subject}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-3 max-w-prose text-sm text-muted-foreground">
        Left out: anyone who has unsubscribed, is part-way through, or has had that email. The first one goes straight away, and can&apos;t be taken back.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy || count === 0} onClick={() => onAdd(from, here)} className={main}>
          {busy ? "One moment…" : count === 0 ? "Nobody to add" : `Send it to ${fans(count)}`}
        </button>
        <button type="button" disabled={busy} onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent/70">
          Cancel
        </button>
      </div>
    </div>
  );
}
