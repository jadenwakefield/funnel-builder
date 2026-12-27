"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { suggestEmail } from "@/lib/email";
import { findEmail } from "@/lib/import";
import { addFans } from "./upload/actions";

// Add one fan by hand, like someone who sent their email in a chat. It saves the
// same way as an uploaded list, so it can't bring back anyone who unsubscribed.

const field =
  "mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm";

export function AddFan() {
  const router = useRouter();
  const email = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  // A likely typo ("gmial.com"). Shown once; pressing Add again keeps theirs.
  const [hint, setHint] = useState<{ from: string; to: string } | null>(null);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    setSaved("");
    setError("");

    const address = findEmail(text("email"));
    if (!address) return setError("Enter one full email address, like sam@example.com.");
    if (!data.has("agreed")) return setError("Tick the box once they've said yes to your emails.");
    const fix = suggestEmail(address);
    if (fix && hint?.from !== address) return setHint({ from: address, to: fix });
    setHint(null);

    setBusy(true);
    const r = await addFans([{ email: address, name: text("name"), city: text("city") }], true).catch(() => ({ ok: false as const, error: "No connection. Try again: nobody is added twice." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.dead) return setError(`${address} can't get email. Check the part after the @.`);
    if (r.left) return setError(`${address} unsubscribed or bounced before, so they stay off your list. They can join again from one of your pages.`);
    if (!r.added && !r.already) return setError(`${address} doesn't look right. Check it and try again.`);
    setSaved(r.added ? `${address} is on your list.` : `${address} was already on your list. If their name or city was missing, it's filled in now.`);
    form.reset();
    email.current?.focus();
    router.refresh();
  };

  return (
    <section className="mb-4 rounded-lg border border-zinc-200 bg-white p-4">
      <h2 className="text-sm font-semibold">Add a fan</h2>
      <p className="mt-0.5 text-xs text-zinc-500">For someone who gave you their email in a chat or at a show. Adding them doesn&apos;t send them anything.</p>
      <form onSubmit={submit} noValidate className="mt-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium">
            Email
            <input ref={email} name="email" type="text" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={() => hint && setHint(null)} className={field} />
          </label>
          <label className="block text-sm font-medium">
            First name (optional)
            <input name="name" autoComplete="off" autoCapitalize="words" maxLength={80} className={field} />
          </label>
          <label className="block text-sm font-medium">
            City (optional)
            <input name="city" autoComplete="off" autoCapitalize="words" maxLength={80} className={field} />
          </label>
        </div>
        {hint && (
          <p role="alert" className="mt-3 text-sm text-zinc-700">
            Did you mean{" "}
            <button
              type="button"
              onClick={() => {
                if (email.current) email.current.value = hint.to;
                setHint(null);
              }}
              className="font-semibold break-all text-blue-700 underline underline-offset-2"
            >
              {hint.to}
            </button>
            ? If not, press Add fan again.
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-3 py-1 text-sm">
            <input name="agreed" type="checkbox" className="size-5 shrink-0 accent-blue-600" />
            They said yes to getting my emails
          </label>
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60 sm:w-auto sm:py-2">
            {busy ? "Adding…" : "Add fan"}
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm break-words text-red-800">
            {error}
          </p>
        )}
        <p role="status" className={saved ? "mt-3 rounded-md bg-green-50 px-3 py-2 text-sm break-words text-green-900" : "sr-only"}>
          {saved}
        </p>
      </form>
    </section>
  );
}
