"use client";

import { useState, useTransition } from "react";
import type { FanAnswers } from "@/lib/surveys/store";
import { reply, type Reply } from "@/lib/surveys/survey";
import { decide } from "../../actions";

// An application's Yes and No. Either one opens an email that's ready to send,
// so a fan always hears back. It can't be changed once it's sent.

const input = "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm";

export function Decide({ fan, title, artist }: { fan: FanAnswers; title: string; artist: string }) {
  const [mail, setMail] = useState<(Reply & { yes: boolean }) | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  if (fan.decision) return <p className={`mt-4 text-sm font-semibold ${fan.decision === "yes" ? "text-green-800" : "text-zinc-600"}`}>{fan.decision === "yes" ? "You said yes" : "You said no"}, and they&apos;ve been emailed.</p>;
  if (!fan.reachable) {
    return (
      <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">
        They&apos;re not on your email list any more, so you can&apos;t answer from here. Write to them yourself at{" "}
        <a href={`mailto:${fan.email}`} className="font-medium break-all underline">
          {fan.email}
        </a>
        .
      </p>
    );
  }
  const open = (yes: boolean) => {
    setError("");
    setMail({ yes, ...reply(yes, title, artist) });
  };
  if (!mail) {
    return (
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => open(true)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          Say yes
        </button>
        <button type="button" onClick={() => open(false)} className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50">
          Say no
        </button>
      </div>
    );
  }
  const set = (patch: Partial<Reply>) => {
    setError("");
    setMail({ ...mail, ...patch });
  };
  const send = () =>
    start(async () => {
      const r = await decide(fan.id, mail.yes, mail).catch(() => ({ ok: false as const, error: "That didn't work. Check your internet, then refresh the page to see if it went." }));
      if (!r.ok) setError(r.error);
      else setMail(null);
    });
  return (
    <div role="group" aria-label={mail.yes ? "Say yes" : "Say no"} className="mt-4 space-y-4 rounded-lg border border-zinc-300 bg-zinc-50 p-4">
      <p className="text-sm font-semibold">{mail.yes ? "Your yes" : "Your no"}, by email</p>
      <label className="block text-sm font-medium">
        Subject
        <input autoFocus value={mail.subject} onChange={(e) => set({ subject: e.target.value })} maxLength={150} className={input} />
      </label>
      <label className="block text-sm font-medium">
        Your email
        <textarea value={mail.body} onChange={(e) => set({ body: e.target.value })} maxLength={20000} rows={8} className={`${input} leading-relaxed`} />
      </label>
      {mail.yes && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Button
            <input value={mail.button_label} onChange={(e) => set({ button_label: e.target.value })} maxLength={40} className={input} />
          </label>
          <label className="block text-sm font-medium">
            Your booking link
            <input value={mail.button_url} onChange={(e) => set({ button_url: e.target.value })} maxLength={2000} inputMode="url" placeholder="https://calendly.com/you" className={input} />
          </label>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={send} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
          {busy ? "Sending…" : mail.yes ? "Send my yes" : "Send my no"}
        </button>
        <button type="button" disabled={busy} onClick={() => setMail(null)} className="rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-200">
          Not yet
        </button>
      </div>
    </div>
  );
}
