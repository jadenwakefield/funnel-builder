"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Notice } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { suggestEmail } from "@/lib/email";
import { findEmail } from "@/lib/import";
import { addFans } from "./upload/actions";

// Add one fan by hand, like someone who sent their email in a chat. It saves the
// same way as an uploaded list, so it can't bring back anyone who unsubscribed.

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
    <Dialog
      onOpenChange={() => {
        setSaved("");
        setError("");
        setHint(null);
      }}
    >
      <DialogTrigger asChild>
        <Button className="font-semibold">
          <Plus aria-hidden /> Add a fan
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a fan</DialogTitle>
          <DialogDescription>For someone who gave you their email in a chat or at a show. Adding them doesn&apos;t send them anything.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          <label className="block space-y-1.5 text-[0.8125rem] font-medium">
            <span>Email</span>
            <Input ref={email} name="email" type="text" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={() => hint && setHint(null)} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5 text-[0.8125rem] font-medium">
              <span>First name (optional)</span>
              <Input name="name" autoComplete="off" autoCapitalize="words" maxLength={80} />
            </label>
            <label className="block space-y-1.5 text-[0.8125rem] font-medium">
              <span>City (optional)</span>
              <Input name="city" autoComplete="off" autoCapitalize="words" maxLength={80} />
            </label>
          </div>
          <label className="flex items-center gap-3 py-1 text-sm">
            <input name="agreed" type="checkbox" className="size-4.5 shrink-0 accent-primary" />
            They said yes to getting my emails
          </label>
          {hint && (
            <Notice role="alert" tone="warn">
              Did you mean{" "}
              <button
                type="button"
                onClick={() => {
                  if (email.current) email.current.value = hint.to;
                  setHint(null);
                }}
                className="font-semibold break-all text-foreground underline underline-offset-2"
              >
                {hint.to}
              </button>
              ? If not, press Add fan again.
            </Notice>
          )}
          {error && (
            <Notice role="alert" tone="bad" className="break-words">
              {error}
            </Notice>
          )}
          <div role="status">
            {saved && (
              <Notice tone="ok" className="break-words">
                {saved}
              </Notice>
            )}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {saved ? "Done" : "Cancel"}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={busy} className="font-semibold">
              {busy ? "Adding…" : "Add fan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
