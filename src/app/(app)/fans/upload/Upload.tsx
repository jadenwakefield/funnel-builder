"use client";

import Link from "next/link";
import { useState } from "react";
import { decodeFile, readList, type ReadList } from "@/lib/import";
import { addFans } from "./actions";

// Pick a file (or paste addresses), see what was found, say they agreed, add them.

const STEP = 500;
const n = (v: number) => v.toLocaleString("en-AU");
type Total = { added: number; already: number; left: number; dead: number };

export function Upload() {
  const [list, setList] = useState<ReadList | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(0); // rows sent so far
  const [busy, setBusy] = useState(false);
  const [total, setTotal] = useState<Total | null>(null);

  const read = (text: string) => {
    const found = readList(text);
    if (!found.rows.length && !found.left) return setError("No email addresses in there. Check it's the right file.");
    setError("");
    setList(found);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 20_000_000) return setError("That file is too big. Keep it under 20 MB.");
    const text = decodeFile(new Uint8Array(await file.arrayBuffer()));
    if (text === null) return setError("That's an Excel file. Open it, choose File, Save as (or Download), pick CSV, then upload that one.");
    read(text);
  };

  const add = async () => {
    if (!list) return;
    setBusy(true);
    setError("");
    const sum: Total = { added: 0, already: 0, left: list.left, dead: 0 };
    for (let i = 0; i < list.rows.length; i += STEP) {
      const r = await addFans(list.rows.slice(i, i + STEP), agreed).catch(() => ({ ok: false as const, error: "No connection. Try again: nobody is added twice." }));
      if (!r.ok) {
        setBusy(false);
        setDone(0);
        return setError(r.error);
      }
      sum.added += r.added;
      sum.already += r.already;
      sum.left += r.left;
      sum.dead += r.dead;
      setDone(Math.min(i + STEP, list.rows.length));
    }
    setBusy(false);
    setTotal(sum);
  };

  const card = "rounded-2xl bg-card ring-1 ring-foreground/[0.08] p-4";
  const problem = error && (
    <p role="alert" className="mt-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {error}
    </p>
  );

  if (total) {
    const lines: [number, string][] = [
      [total.already, total.already === 1 ? "was already your fan" : "were already your fans"],
      [total.left, "had unsubscribed or bounced before, so they stay off"],
      [total.dead, total.dead === 1 ? "has an address that can't get email" : "have an address that can't get email"],
    ];
    return (
      <section className={card} role="status">
        <h2 className="text-lg font-semibold">{total.added === 1 ? "1 fan added" : `${n(total.added)} fans added`}</h2>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          {lines.filter(([v]) => v > 0).map(([v, words]) => (
            <li key={words}>
              <strong className="tabular-nums">{n(v)}</strong> {words}
            </li>
          ))}
        </ul>
        <div className="mt-4 flex gap-2">
          <Link href="/fans" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
            See your fans
          </Link>
          <Link href="/emails" className="rounded-lg border border-input px-4 py-2 text-sm font-medium hover:bg-foreground/[0.045]">
            Email them
          </Link>
        </div>
      </section>
    );
  }

  if (list) {
    const names = list.rows.filter((r) => r.name).length;
    const cities = list.rows.filter((r) => r.city).length;
    return (
      <section className={card}>
        <h2 className="text-lg font-semibold">{list.rows.length === 1 ? "1 person found" : `${n(list.rows.length)} people found`}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {n(names)} with a first name, {n(cities)} with a city.
        </p>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          {list.doubles > 0 && <li>{n(list.doubles)} listed twice, so we&apos;ll add them once.</li>}
          {list.left > 0 && <li>{n(list.left)} left out: your file says they unsubscribed or bounced.</li>}
          {list.broken.length > 0 && (
            <li>
              {n(list.broken.length)} left out: not a full email address, like <span className="break-all">&quot;{list.broken[0]}&quot;</span>.
            </li>
          )}
        </ul>
        {list.rows.length > 0 && (
          <>
            <table className="mt-4 w-full text-left text-sm">
              <caption className="pb-1 text-left text-xs text-muted-foreground">The first few, to check they look right</caption>
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th className="py-1.5 pr-3 font-semibold">Email</th>
                  <th className="py-1.5 pr-3 font-semibold">First name</th>
                  <th className="py-1.5 font-semibold">City</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.rows.slice(0, 5).map((r) => (
                  <tr key={r.email}>
                    <td className="py-1.5 pr-3 break-all">{r.email}</td>
                    <td className="py-1.5 pr-3">{r.name}</td>
                    <td className="py-1.5">{r.city}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <label className="mt-5 flex items-start gap-3 text-sm">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={busy} className="mt-0.5 size-5 shrink-0 accent-foreground" />
              <span>These people agreed to get emails from me. I didn&apos;t buy this list or collect it from websites.</span>
            </label>
          </>
        )}
        {problem}
        <div className="mt-4 flex items-center gap-2">
          <button type="button" onClick={add} disabled={busy || !agreed || !list.rows.length} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
            {busy ? `Adding… ${n(done)} of ${n(list.rows.length)}` : `Add ${n(list.rows.length)} fans`}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setList(null);
              setAgreed(false);
              setError("");
            }}
            className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent/70"
          >
            Pick another file
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={card}>
      <h2 className="font-semibold">Bring the fans you already have</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Export your list from Mailchimp, Kit or a spreadsheet as a CSV file. It needs a column of email addresses. First names and cities come across too if they&apos;re there.
      </p>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void pick(e.dataTransfer.files[0]);
        }}
        className="mt-4 flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed border-input px-4 py-8 text-center text-sm focus-within:border-ring hover:border-foreground/40"
      >
        <span className="font-semibold text-foreground">Choose a file</span>
        <span className="mt-1 text-muted-foreground">or drop it here</span>
        <input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" onChange={(e) => void pick(e.target.files?.[0])} className="sr-only" />
      </label>
      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          read(String(new FormData(e.currentTarget).get("pasted") ?? ""));
        }}
      >
        <label className="block text-sm font-medium">
          Or paste the addresses, one on each line
          <textarea name="pasted" rows={4} className="mt-1 w-full rounded-lg border border-input px-3 py-2 text-base font-normal outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 sm:text-sm" />
        </label>
        <button type="submit" className="mt-2 rounded-lg border border-input px-4 py-2 text-sm font-medium hover:bg-foreground/[0.045]">
          Use these
        </button>
      </form>
      {problem}
    </section>
  );
}
