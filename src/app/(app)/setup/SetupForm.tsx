"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { slugify } from "@/lib/slug";
import { finishSetup } from "./actions";

const linkFrom = (name: string) => (name.trim() ? slugify(name).slice(0, 40).replace(/-+$/, "") : "");

type Start = { name: string; replyTo: string; handle: string };

// before: what goes in front of their link name, or null when they can't pick one.
// askReply: false when replies land in the builder's Inbox.
export function SetupForm({ start, before, askReply }: { start: Start; before: string | null; askReply: boolean }) {
  const [state, action, busy] = useActionState(finishSetup, {});
  const [v, setV] = useState({ ...start, handle: start.handle || linkFrom(start.name) });
  // Their link follows their name until they type their own.
  const [ownLink, setOwnLink] = useState(!!start.handle);
  const set = (more: Partial<Start>) => setV((was) => ({ ...was, ...more }));

  return (
    <form action={action} className="space-y-5">
      <Field label="Your artist name" help="Fans see this on your emails.">
        <Input name="from_name" required maxLength={60} value={v.name} autoComplete="off" className="mt-2 h-11" onChange={(e) => set({ name: e.target.value, ...(ownLink ? {} : { handle: linkFrom(e.target.value) }) })} />
      </Field>
      {before !== null && (
        <Field label="Your link" help={<>Your pages will be at <span className="break-all">{`${before}${linkFrom(v.handle) || "your-name"}/page-name`}</span></>}>
          <Input name="handle" required minLength={2} maxLength={40} value={v.handle} autoComplete="off" autoCapitalize="none" spellCheck={false} className="mt-2 h-11" onChange={(e) => { setOwnLink(true); set({ handle: e.target.value }); }} />
        </Field>
      )}
      {askReply && (
        <Field label="Where should fans' replies go?" help="Fans can see this email address.">
          <Input name="reply_to" type="email" required maxLength={254} value={v.replyTo} className="mt-2 h-11" onChange={(e) => set({ replyTo: e.target.value })} />
        </Field>
      )}
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy} className="h-11 w-full font-semibold">
        {busy ? "Saving…" : "Save and make my first page"}
      </Button>
    </form>
  );
}

function Field({ label, help, children }: { label: string; help: ReactNode; children: ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      {children}
      <span className="mt-2 block text-[0.8125rem] leading-5 font-normal text-muted-foreground">{help}</span>
    </label>
  );
}
