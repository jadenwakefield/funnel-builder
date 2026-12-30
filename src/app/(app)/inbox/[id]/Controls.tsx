"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { answer, markRead } from "../actions";

// Opening a conversation marks it as read. Done from the page itself, so a
// browser loading it early in the background doesn't count.
export function MarkRead({ thread }: { thread: string }) {
  useEffect(() => {
    void markRead(thread);
  }, [thread]);
  return null;
}

export function DeleteButton() {
  const { pending } = useFormStatus();
  const [sure, setSure] = useState(false);
  if (!sure) {
    return (
      <button type="button" onClick={() => setSure(true)} className="rounded-md px-3 py-1.5 text-sm text-destructive hover:bg-destructive/10">
        Delete
      </button>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <button type="submit" disabled={pending} className="rounded-md bg-destructive px-3 py-1.5 text-sm font-medium text-background hover:bg-destructive/90 disabled:opacity-60">
        {pending ? "Deleting…" : "Delete for good"}
      </button>
      <button type="button" onClick={() => setSure(false)} className="rounded-md px-3 py-1.5 text-sm text-foreground/85 hover:bg-accent/70">
        Keep it
      </button>
    </span>
  );
}

export function AnswerBox({ thread, name, from, paused }: { thread: string; name: string | null; from: string; paused: boolean }) {
  const [words, setWords] = useState("");
  // Refs, not state: a quick second press comes before the page has redrawn.
  const id = useRef<string | null>(null);
  const sending = useRef(false);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const to = name?.split(" ")[0] || "them";

  const send = () => {
    if (sending.current || !words.trim()) return;
    sending.current = true;
    const mine = (id.current ??= crypto.randomUUID());
    start(async () => {
      setError("");
      const r = await answer(mine, thread, words).catch(() => ({ ok: false as const, error: "We lost the connection, so we're not sure that went. Press Send again: it can't go twice." }));
      sending.current = false;
      if (!r.ok) return setError(r.error);
      id.current = null;
      setWords("");
    });
  };

  if (paused) return <p className="mt-6 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">Your emails are paused, so you can&apos;t answer right now.</p>;
  return (
    <form
      className="mt-6 rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label className="sr-only" htmlFor="answer">
        Write back
      </label>
      <textarea
        id="answer"
        value={words}
        readOnly={busy}
        onChange={(e) => {
          setWords(e.target.value);
          id.current = null; // different words are a different email
        }}
        rows={4}
        maxLength={20000}
        placeholder={`Write back to ${to}…`}
        className="w-full resize-y rounded-md px-2 py-1.5 text-base outline-none focus:ring-2 focus:ring-ring/30"
      />
      {error && (
        <p role="alert" className="px-2 pb-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2">
        <p className="text-xs break-all text-muted-foreground">From {from}</p>
        <button type="submit" disabled={busy || !words.trim()} className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
          {busy ? "Sending…" : "Send"}
        </button>
      </div>
    </form>
  );
}
