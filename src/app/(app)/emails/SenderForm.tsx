"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SenderRow } from "@/lib/mail/store";
import { saveSender } from "./actions";

// Who an artist's emails come from. Open the first time, then one line.
// bare: inside the publish window, which has its own title and frame.

export function SenderForm({ sender, suggestedName, loginEmail, inboxDomain, bare, onSaved }: { sender: SenderRow | null; suggestedName: string; loginEmail: string; inboxDomain: string | null; bare?: boolean; onSaved?: () => void }) {
  const [state, action, busy] = useActionState(saveSender, {});
  const [open, setOpen] = useState(!sender);
  // Close it once it has saved (state is a new object for each save).
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state.saved) setOpen(false);
  }
  useEffect(() => {
    if (state.saved) onSaved?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each save
  }, [state]);

  if (sender && !open) {
    return (
      <section className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-5 text-sm">
        <p className="min-w-0 flex-1">
          {sender.seen ? (
            <>
              Your emails come from <strong>{sender.from_name}</strong>, <strong className="break-all">{sender.seen}</strong>. When fans write back, it lands in your Inbox.
            </>
          ) : (
            <>
              Your emails come from <strong>{sender.from_name}</strong>. Replies go to <strong className="break-all">{sender.reply_to}</strong>.
            </>
          )}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          Change
        </Button>
      </section>
    );
  }

  return (
    <form action={action} className={bare ? "" : "rounded-lg border bg-card p-5"}>
      {!bare && <h2 className="font-semibold">Who are your emails from?</h2>}
      {!sender && !bare && <p className="mt-1 text-sm text-muted-foreground">Set this once. From then on, fans who join your funnels get a welcome email with their download.</p>}
      <div className={`space-y-5 ${bare ? "" : "mt-5"}`}>
        <Field label="Your artist name">
          <Input name="from_name" required maxLength={60} defaultValue={sender?.from_name ?? suggestedName} autoComplete="off" className="mt-1.5" />
        </Field>
        {!inboxDomain && (
          <Field label="Replies go to" help="Fans can see this address.">
            <Input name="reply_to" type="email" required maxLength={254} defaultValue={sender?.reply_to ?? loginEmail} className="mt-1.5" />
          </Field>
        )}
        {sender?.inbox && sender.seen === sender.inbox && (
          <Field label="Your email address" help="The one address fans see. Change it any time: your old one keeps working, so you won't miss a reply.">
            <span className="mt-1.5 flex items-center gap-1">
              <Input name="inbox_name" required minLength={2} maxLength={40} defaultValue={sender.inbox.split("@")[0]} autoComplete="off" autoCapitalize="none" spellCheck={false} className="min-w-0 flex-1" />
              <span className="shrink-0 font-normal text-muted-foreground">@{inboxDomain}</span>
            </span>
          </Field>
        )}
        <Field label="Postal address (optional)" help="Shown at the bottom of every email. US law asks for one if you have fans there. A PO box is fine.">
          <Input name="address" maxLength={200} defaultValue={sender?.address ?? ""} autoComplete="off" className="mt-1.5" />
        </Field>
      </div>
      {state.error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {state.error}
        </p>
      )}
      <div className="mt-6 flex gap-2">
        <Button type="submit" disabled={busy} className="font-semibold">
          {busy ? "Saving…" : "Save"}
        </Button>
        {sender && (
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="block text-[0.8125rem] font-medium text-foreground/90">
      {label}
      {children}
      {help && <span className="mt-1.5 block text-[0.8125rem] leading-5 font-normal text-pretty text-muted-foreground">{help}</span>}
    </label>
  );
}
