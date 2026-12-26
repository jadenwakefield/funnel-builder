"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { PartyCard } from "@/blocks/party/PartyCard";
import { DEFAULTS, MAILS, partyMail, partyProblems, stage, type MailWords, type Party, type PartyMail } from "@/lib/events/event";
import type { Guest, PartyRow } from "@/lib/events/store";
import { renderMail } from "@/lib/mail/render";
import type { SenderRow } from "@/lib/mail/store";
import type { Theme } from "@/lib/types";
import { themeVars } from "@/runtime/theme";
import { deleteParty, saveParty, sendReplay, setPartyClosed, type Sending } from "../actions";

// One listening party: when it is, where fans watch, the emails that go out by
// themselves, and who's coming. It saves by itself a moment after you stop typing.

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm";
const main = "rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50";
const quiet = "rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium hover:bg-zinc-50";
const card = "rounded-lg border border-zinc-200 bg-white p-4";
const n = (v: number) => v.toLocaleString("en-AU");
const pad = (v: number) => String(v).padStart(2, "0");
// A moment as this computer's clock shows it, for the date box.
const local = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

type Props = { row: PartyRow; guests: Guest[]; sender: SenderRow | null; loginEmail: string; link: string; theme: Theme };

export function PartyEditor({ row, guests, sender, loginEmail, link, theme }: Props) {
  const { id } = row;
  const [p, setP] = useState<Party>({ title: row.title, about: row.about, starts_at: row.starts_at, zone: row.zone, minutes: row.minutes, watch_url: row.watch_url, replay_url: row.replay_url, emails: row.emails });
  const [saved, setSaved] = useState<"saved" | "saving" | string>("saved");
  const [note, setNote] = useState<Sending | null>(null);
  const [open, setOpen] = useState<PartyMail | null>(null);
  const [asking, setAsking] = useState<"" | "replay" | "delete" | "off">("");
  const [busy, start] = useTransition();
  // Dates and "is it over" need this computer's clock, which the server doesn't have.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock must start on the client
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // ---------- saving: a moment after the last change, one save at a time ----------
  const latest = useRef(p);
  const version = useRef(row.version);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<string | null> | null>(null);
  const flush = useCallback(async (): Promise<string | null> => {
    clearTimeout(timer.current);
    while (running.current) {
      const wrong = await running.current;
      if (wrong) return wrong;
    }
    const sent = latest.current;
    const job = saveParty(id, sent, version.current)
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
  const change = (patch: Partial<Party>) => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setP(next);
    setNote(null);
    setAsking("");
    setSaved("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  };
  useEffect(() => {
    if (saved === "saved") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved]);

  const setDate = (v: string) => {
    const at = new Date(v);
    change({ starts_at: Number.isNaN(at.getTime()) ? null : at.toISOString(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone || p.zone });
  };
  const setMail = (mail: PartyMail, patch: Partial<MailWords>) => change({ emails: { ...p.emails, [mail]: { ...DEFAULTS[mail], ...p.emails[mail], ...patch } } });

  const is = now === null ? "soon" : stage(p, now);
  const todo = now === null ? [] : partyProblems(p, now);
  const came = guests.filter((g) => g.cameAt).length;
  const missed = guests.filter((g) => !g.cameAt && g.reachable).length;
  const replay = () =>
    start(async () => {
      const unsaved = saved === "saved" ? null : await flush();
      setAsking("");
      setNote(unsaved ? { ok: false, error: unsaved } : await sendReplay(id).catch((): Sending => ({ ok: false, error: "That didn't work. Check your internet and try again." })));
    });

  return (
    <>
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/parties" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Parties
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{p.title.trim() || "New listening party"}</h1>
        <span aria-live="polite" className={`text-xs ${saved === "saved" || saved === "saving" ? "text-zinc-500" : "text-red-700"}`}>
          {saved === "saved" ? "Saved" : saved === "saving" ? "Saving…" : saved}
        </span>
      </header>

      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          {row.closed && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">You&apos;ve called this one off. No more reminders go out.</p>}
          {!sender && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">
              Reminders can&apos;t go out until you <Link href="/emails" className="font-medium underline">set who your emails are from</Link>.
            </p>
          )}
          {!row.closed && todo.length > 0 && (
            <div className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">
              <strong className="font-semibold">Still to do</strong>
              <ul className="mt-1 list-disc pl-5">
                {todo.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}

          <section className={`${card} space-y-4`}>
            <label className="block text-sm font-medium">
              Name
              <input value={p.title} onChange={(e) => change({ title: e.target.value })} maxLength={100} placeholder="First listen: my new single" className={input} />
            </label>
            <label className="block text-sm font-medium">
              What happens at it
              <textarea value={p.about} onChange={(e) => change({ about: e.target.value })} maxLength={1000} rows={3} placeholder="I'll play the song before anyone else hears it, tell you where it came from, and answer your questions." className={input} />
            </label>
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <label className="block text-sm font-medium">
                Day and time
                <input type="datetime-local" value={now === null ? "" : local(p.starts_at)} onChange={(e) => setDate(e.target.value)} className={input} />
                <span className="mt-1 block text-xs font-normal text-zinc-500">Your time. Fans see it in theirs.</span>
              </label>
              <label className="block text-sm font-medium">
                Minutes
                <input type="number" min={10} max={600} step={5} value={p.minutes} onChange={(e) => change({ minutes: Number(e.target.value) || 0 })} className={input} />
              </label>
            </div>
            <label className="block text-sm font-medium">
              Where fans watch
              <input value={p.watch_url} onChange={(e) => change({ watch_url: e.target.value })} maxLength={2000} inputMode="url" placeholder="Your YouTube, Zoom or other live link" className={input} />
              <span className="mt-1 block text-xs font-normal text-zinc-500">Hidden until 10 minutes before it starts. Only people on your list get in.</span>
            </label>
          </section>

          <section className={card}>
            <h2 className="font-semibold">The replay</h2>
            <p className="mt-1 text-sm text-zinc-600">Record it, then paste the link here. Fans who missed it can watch it afterwards.</p>
            <input value={p.replay_url} onChange={(e) => change({ replay_url: e.target.value })} maxLength={2000} inputMode="url" aria-label="Replay link" placeholder="https://…" className={input} />
            {is === "over" && !row.closed && (
              <div className="mt-3">
                {asking === "replay" ? (
                  <span role="alertdialog" aria-label="Send the replay?" className="flex flex-wrap items-center gap-2 text-sm">
                    Email it to {n(missed)} {missed === 1 ? "fan" : "fans"}?
                    <button type="button" autoFocus disabled={busy} onClick={replay} className={main}>
                      {busy ? "Sending…" : "Yes, send it"}
                    </button>
                    <button type="button" onClick={() => setAsking("")} className="rounded-lg px-3 py-2 hover:bg-zinc-100">
                      Not yet
                    </button>
                  </span>
                ) : (
                  <button type="button" disabled={busy || !p.replay_url || missed === 0} onClick={() => setAsking("replay")} className={main}>
                    Email it to people who missed it
                  </button>
                )}
              </div>
            )}
            {note && (
              <p role={note.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${note.ok ? "bg-green-50 text-green-900" : "bg-red-50 text-red-800"}`}>
                {note.ok ? note.message : note.error}
              </p>
            )}
          </section>

          <section aria-label="Emails">
            <h2 className="font-semibold">Emails</h2>
            <p className="mt-1 mb-3 text-sm text-zinc-600">Only people who save a spot get these. They&apos;re ready to go, and you can change the words.</p>
            <ol className="space-y-2">
              {MAILS.map(({ mail, name, when }) => (
                <MailRow key={mail} name={name} when={when} open={open === mail} onOpen={() => setOpen(open === mail ? null : mail)} party={p} mail={mail} sender={sender} loginEmail={loginEmail} onEdit={(patch) => setMail(mail, patch)} />
              ))}
            </ol>
          </section>

          <Guests guests={guests} came={came} started={is !== "soon"} />

          <section className="flex flex-wrap items-center gap-2">
            {asking === "off" ? (
              <span role="alertdialog" aria-label="Call it off?" className="flex flex-wrap items-center gap-2 text-sm">
                Call it off? Reminders stop, but nobody is told. Send them an email yourself.
                <button type="button" autoFocus disabled={busy} onClick={() => start(async () => { await setPartyClosed(id, true); setAsking(""); })} className="rounded-lg bg-red-700 px-3 py-2 font-semibold text-white hover:bg-red-800">
                  Yes, call it off
                </button>
                <button type="button" onClick={() => setAsking("")} className="rounded-lg px-3 py-2 hover:bg-zinc-200">
                  No
                </button>
              </span>
            ) : asking === "delete" ? (
              <span role="alertdialog" aria-label="Delete this party?" className="flex flex-wrap items-center gap-2 text-sm">
                {row.saved ? `Delete it and its list of ${n(row.saved)} for good?` : "Delete it?"}
                <button
                  type="button"
                  autoFocus
                  disabled={busy}
                  onClick={() => {
                    clearTimeout(timer.current);
                    setSaved("saved");
                    start(() => deleteParty(id));
                  }}
                  className="rounded-lg bg-red-700 px-3 py-2 font-semibold text-white hover:bg-red-800"
                >
                  Yes
                </button>
                <button type="button" onClick={() => setAsking("")} className="rounded-lg px-3 py-2 hover:bg-zinc-200">
                  No
                </button>
              </span>
            ) : (
              <>
                {is === "soon" && (
                  <button type="button" disabled={busy} onClick={() => (row.closed ? start(() => setPartyClosed(id, false)) : setAsking("off"))} className={quiet}>
                    {row.closed ? "It's back on" : "Call it off"}
                  </button>
                )}
                <span className="flex-1" />
                <button type="button" onClick={() => setAsking("delete")} className="rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-50">
                  Delete
                </button>
              </>
            )}
          </section>
        </div>

        <aside>
          <div className="space-y-4 lg:sticky lg:top-4">
            <div style={{ ...themeVars(theme), fontFamily: "var(--fb-body-font)" }} className="rounded-2xl bg-[var(--fb-bg)] p-5">
              <PartyCard id={id} party={{ ...p, replay: !!p.replay_url, closed: row.closed, saved: false, artist: sender?.from_name ?? "" }} fanKey={null} known={false} saved={false} live={false} link={link} onSaved={() => {}} onJoin={() => {}} />
            </div>
            <div className={card}>
              <h2 className="font-semibold">Getting people to it</h2>
              <p className="mt-1 text-sm text-zinc-600">
                Add the <strong className="font-semibold">Listening party</strong> block to any funnel page and pick this one.
              </p>
              <p className="mt-3 text-sm text-zinc-600">In an email to your fans, use this link. They save a spot with one press.</p>
              <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link for your emails" className={input} />
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}

function MailRow({ name, when, open, onOpen, party, mail, sender, loginEmail, onEdit }: { name: string; when: string; open: boolean; onOpen: () => void; party: Party; mail: PartyMail; sender: SenderRow | null; loginEmail: string; onEdit: (patch: Partial<MailWords>) => void }) {
  const words = party.emails[mail] ?? DEFAULTS[mail];
  const shown = partyMail(party, mail);
  const html = open ? renderMail({ subject: shown.subject, body: shown.body, buttonLabel: shown.button_label, buttonUrl: "https://example.com" }, { fromName: sender?.from_name ?? "You", replyTo: sender?.reply_to ?? loginEmail, address: sender?.address }, { name: "Sam", unsubscribeUrl: "#" }).html : "";
  return (
    <li className={`rounded-lg border bg-white ${open ? "border-blue-500 ring-1 ring-blue-500" : "border-zinc-200"}`}>
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex w-full items-center gap-2 rounded-lg px-4 py-3 text-left hover:bg-zinc-50">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{name}</span>
          <span className="mt-0.5 block text-xs text-zinc-600">{when}</span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-zinc-500 ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="space-y-4 border-t border-zinc-200 p-4">
          <label className="block text-sm font-medium">
            Subject
            <input value={words.subject} onChange={(e) => onEdit({ subject: e.target.value })} maxLength={150} className={input} />
          </label>
          <label className="block text-sm font-medium">
            Email
            <textarea value={words.body} onChange={(e) => onEdit({ body: e.target.value })} maxLength={20000} rows={8} className={`${input} leading-relaxed`} />
            <span className="mt-1 block text-xs font-normal text-zinc-500">{"{name} is their first name, {party} is the party's name, and {when} is the day and time."}</span>
          </label>
          <label className="block text-sm font-medium">
            Button
            <input value={words.button_label} onChange={(e) => onEdit({ button_label: e.target.value })} maxLength={40} className={input} />
          </label>
          {party.emails[mail] && (
            <button type="button" onClick={() => onEdit(DEFAULTS[mail])} className="rounded-md px-2 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50">
              Use our words again
            </button>
          )}
          <div>
            <p className="mb-1 text-sm font-medium text-zinc-600">What they get: {shown.subject}</p>
            <iframe title={`Preview of ${name}`} srcDoc={html} sandbox="" className="h-80 w-full rounded-lg border border-zinc-200 bg-white" />
          </div>
        </div>
      )}
    </li>
  );
}

const PAGE = 50;
function Guests({ guests, came, started }: { guests: Guest[]; came: number; started: boolean }) {
  const [rows, setRows] = useState(PAGE);
  return (
    <section className={card}>
      <h2 className="font-semibold">Who&apos;s coming</h2>
      {guests.length === 0 ? (
        <p className="mt-1 text-sm text-zinc-600">Nobody has saved a spot yet. They show up here as soon as they do.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-zinc-600">
            {n(guests.length)} saved a spot{started && `. ${n(came)} came`}.
          </p>
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {guests.slice(0, rows).map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block font-medium break-words">{g.name?.trim() || g.email}</span>
                  {g.name?.trim() && <span className="block text-xs break-all text-zinc-500">{g.email}</span>}
                </span>
                {started && <span className={`shrink-0 text-xs ${g.cameAt ? "font-semibold text-green-800" : "text-zinc-500"}`}>{g.cameAt ? "Came" : "Missed it"}</span>}
              </li>
            ))}
          </ul>
          {guests.length > rows && (
            <button type="button" onClick={() => setRows(rows + PAGE)} className="mt-3 rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-zinc-50">
              Show more
            </button>
          )}
        </>
      )}
    </section>
  );
}
