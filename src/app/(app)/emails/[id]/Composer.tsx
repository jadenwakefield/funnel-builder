"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { renderMail, whatsWrong } from "@/lib/mail/render";
import type { EmailWords, SenderRow } from "@/lib/mail/store";
import { SurveyPicker } from "@/app/(app)/surveys/SurveyPicker";
import { WhoPicker } from "@/app/(app)/surveys/WhoPicker";
import type { SurveyLink } from "@/lib/surveys/store";
import { whoProblem, type Asked } from "@/lib/surveys/who";
import { countFans, deleteEmail, saveEmail, sendEmail, sendTest, type Result } from "../actions";
import { Preview } from "./Preview";

// Write an email, see it as fans will, send yourself a test, then send it.
// It saves by itself a moment after you stop typing.

const input = "mt-1 w-full rounded-lg border border-input bg-card px-3 py-2 text-base font-normal outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 sm:text-sm";
const n = (v: number) => `${v.toLocaleString("en-AU")} ${v === 1 ? "fan" : "fans"}`;

type Props = {
  id: string;
  first: EmailWords;
  sender: SenderRow | null;
  loginEmail: string;
  on: boolean;
  everyone: number;
  cities: { key: string; name: string; fans: number }[];
  surveys: SurveyLink[];
  asked: Asked[];
};

export function Composer({ id, first, sender, loginEmail, on, everyone, cities, surveys, asked }: Props) {
  const [w, setW] = useState<EmailWords>({ subject: first.subject, body: first.body, button_label: first.button_label, button_url: first.button_url, city: first.city, who: first.who });
  const [saved, setSaved] = useState<"saved" | "saving" | string>("saved");
  const [note, setNote] = useState<Result | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turn = useRef(0);

  const change = (patch: Partial<EmailWords>) => {
    const next = { ...w, ...patch };
    setW(next);
    setNote(null);
    setAsking(false);
    setSaved("saving");
    clearTimeout(timer.current);
    const mine = ++turn.current;
    timer.current = setTimeout(async () => {
      const r = await saveEmail(id, next).catch((): Result => ({ ok: false, error: "That didn't save. Check your internet." }));
      if (mine === turn.current) setSaved(r.ok ? "saved" : r.error);
    }, 800);
  };
  const set = (key: Exclude<keyof EmailWords, "who">, value: string) => change({ [key]: value });

  // Leaving with words that haven't saved: the browser asks first.
  useEffect(() => {
    if (saved === "saved") return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [saved]);

  const city = cities.find((c) => c.key === w.city);
  // By survey answers, only the server can count them.
  const whoWrong = whoProblem(w.who, asked);
  const by = w.who && !whoWrong ? JSON.stringify([w.city, w.who]) : "";
  const [told, setTold] = useState({ by: "", fans: 0 });
  useEffect(() => {
    if (!by) return;
    let here = true;
    const [c, x] = JSON.parse(by) as [string, EmailWords["who"]];
    const t = setTimeout(() => countFans(c, x).then((fans) => here && setTold({ by, fans }), () => {}), 300);
    return () => {
      here = false;
      clearTimeout(t);
    };
  }, [by]);
  const counting = !!by && told.by !== by;
  const count = w.who ? (whoWrong || counting ? 0 : told.fans) : w.city ? (city?.fans ?? 0) : everyone;
  const who = w.city ? `${n(count)} in ${city?.name ?? w.city}` : n(count);
  const words = { subject: w.subject, body: w.body, buttonLabel: w.button_label, buttonUrl: w.button_url };
  const mail = renderMail(words, { fromName: sender?.from_name ?? "You", replyTo: sender?.reply_to ?? loginEmail, address: sender?.address }, { name: "Sam", unsubscribeUrl: "#" });
  const cant = !on ? "Emails aren't switched on for this builder yet." : !sender ? "sender" : sender.paused_at ? "Your emails are paused." : whoWrong ? whoWrong : counting ? "Counting your fans…" : count === 0 ? "There's nobody to send this to yet." : null;

  const run = (job: () => Promise<Result>) => {
    clearTimeout(timer.current); // the job saves first
    turn.current++;
    start(async () => {
      const r = await job().catch((): Result => ({ ok: false, error: "That didn't work. Check your internet and try again." }));
      setNote(r);
      setAsking(false);
      setSaved(r.ok ? "saved" : saved === "saving" ? "Not saved yet" : saved);
    });
  };

  const ask = () => {
    const wrong = whatsWrong(words);
    if (wrong) return setNote({ ok: false, error: wrong });
    setNote(null);
    setAsking(true);
  };

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_400px]">
      <div className="space-y-4 rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-4">
        <label className="block text-sm font-medium">
          Where they are
          <select value={w.city} onChange={(e) => set("city", e.target.value)} className={input}>
            <option value="">Everyone ({n(everyone)})</option>
            {w.city && !city && <option value={w.city}>{w.city} (0 fans)</option>}
            {cities.map((c) => (
              <option key={c.key} value={c.key}>
                Fans in {c.name} ({c.fans.toLocaleString("en-AU")})
              </option>
            ))}
          </select>
        </label>
        <WhoPicker surveys={asked} value={w.who} onChange={(x) => change({ who: x })} className={input} />
        <label className="block text-sm font-medium">
          Subject
          <input value={w.subject} onChange={(e) => set("subject", e.target.value)} maxLength={150} placeholder="My new song is out" className={input} />
        </label>
        <label className="block text-sm font-medium">
          Your email
          <textarea value={w.body} onChange={(e) => set("body", e.target.value)} maxLength={20000} rows={14} className={`${input} leading-relaxed`} />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            {"{name}"} becomes their first name. **Two stars** make bold. Links work when you paste them in.
          </span>
        </label>
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="sr-only">Button</legend>
          <label className="block text-sm font-medium">
            Button (optional)
            <input value={w.button_label} onChange={(e) => set("button_label", e.target.value)} maxLength={40} placeholder="Listen now" className={input} />
          </label>
          <label className="block text-sm font-medium">
            Where it goes
            <input value={w.button_url} onChange={(e) => set("button_url", e.target.value)} maxLength={2000} inputMode="url" placeholder="https://…" className={input} />
          </label>
        </fieldset>
        <SurveyPicker surveys={surveys} label={w.button_label} url={w.button_url} onPick={change} className={input} />

        {note && (
          <p role={note.ok ? "status" : "alert"} className={`rounded-md px-3 py-2 text-sm ${note.ok ? "bg-ok/12 text-ok" : "bg-destructive/10 text-destructive"}`}>
            {note.ok ? note.message : note.error}
          </p>
        )}
        {cant && (
          <p className="rounded-md bg-warn/12 px-3 py-2 text-sm text-foreground">
            {cant === "sender" ? (
              <>
                Before you can send, <Link href="/emails" className="font-medium underline">set who your emails are from</Link>.
              </>
            ) : (
              cant
            )}
          </p>
        )}

        {asking ? (
          <div role="alertdialog" aria-label="Send this email?" className="rounded-lg border border-input bg-secondary/50 p-4">
            <p className="font-semibold">Send to {who}?</p>
            <p className="mt-1 text-sm text-muted-foreground">You can&apos;t change it or take it back once it&apos;s sent.</p>
            <div className="mt-3 flex gap-2">
              <button type="button" autoFocus disabled={busy} onClick={() => run(() => sendEmail(id, w))} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
                {busy ? "Sending…" : "Yes, send it"}
              </button>
              <button type="button" disabled={busy} onClick={() => setAsking(false)} className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent/70">
                Not yet
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy || !!cant} onClick={ask} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
              {cant === "Counting your fans…" ? "Counting…" : `Send to ${who}`}
            </button>
            <button type="button" disabled={busy || !on || !sender} onClick={() => run(() => sendTest(id, w))} className="rounded-lg border border-input px-4 py-2 text-sm font-medium hover:bg-foreground/[0.045] disabled:opacity-50">
              {busy ? "Sending…" : "Send me a test"}
            </button>
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {saved === "saved" ? "Saved" : saved === "saving" ? "Saving…" : saved}
            </span>
            <form action={deleteEmail.bind(null, id)}>
              <button type="submit" className="rounded-lg px-3 py-2 text-sm text-destructive hover:bg-destructive/10">
                Delete draft
              </button>
            </form>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Only email people who asked to hear from you. The team behind this builder can read the emails you send, to help you and to keep spam out.</p>
      </div>
      <Preview html={mail.html} subject={mail.subject} from={sender?.from_name ?? "You"} />
    </div>
  );
}
