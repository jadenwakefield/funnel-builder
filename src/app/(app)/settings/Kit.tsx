"use client";

import { useActionState, useState } from "react";
import type { KitForm } from "@/lib/kit/api";
import { chooseForms, connectKit, disconnectKit, type KitState } from "./kitActions";

const main = "rounded-md bg-foreground px-4 py-2 text-sm font-semibold text-background hover:bg-foreground/90 disabled:cursor-wait disabled:opacity-60";

export type KitLink = { account_name: string; everyone: boolean; forms: number[]; started_at: string | null; looked_at: string | null; problem: string | null };

function Problem({ text }: { text?: string }) {
  return text ? (
    <p role="alert" className="mt-3 text-sm text-destructive">
      {text}
    </p>
  ) : null;
}

export function ConnectKit() {
  const [state, action, pending] = useActionState<KitState, FormData>(connectKit, {});
  return (
    <>
      <p className="mt-2 text-sm text-muted-foreground">
        Use Kit for a sign-up form somewhere else? Connect it and your two lists stay the same: new fans go both ways, and anyone who unsubscribes from one comes off the other.
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-foreground/85">
        <li>
          Open{" "}
          <a href="https://app.kit.com/account_settings/developer_settings" target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
            Kit&apos;s Developer settings
          </a>{" "}
          and press <strong>Add API key</strong>.
        </li>
        <li>
          Name it anything. For permissions, pick <strong>Everything except sending</strong>.
        </li>
        <li>Copy the key and paste it here. Kit shows it once.</li>
      </ol>
      <form action={action} className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-60 text-sm font-medium">
          Kit API key
          <input name="key" type="password" required autoComplete="off" spellCheck={false} className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-base font-normal sm:text-sm" />
        </label>
        <button type="submit" disabled={pending} className={main}>
          {pending ? "Checking with Kit…" : "Connect Kit"}
        </button>
      </form>
      <Problem text={state.error} />
      <p className="mt-3 text-xs text-muted-foreground">The key is scrambled before it&apos;s saved, and is only used to keep your lists the same. Nothing moves until the next step.</p>
    </>
  );
}

const PROBLEMS: Record<string, string> = {
  key: "Kit doesn't accept your key any more. Disconnect, then connect with a new one.",
  access: "Your key isn't allowed to do all of this. Disconnect, then connect with one that has \"Everything except sending\".",
  limit: "Kit asked us to slow down. It carries on by itself in a few minutes.",
  down: "Kit didn't answer last time. It tries again by itself.",
};

export function ConnectedKit({ link, forms }: { link: KitLink; forms: KitForm[] | null }) {
  const [picking, setPicking] = useState(false);
  const [stop, disconnect, stopping] = useActionState<KitState>(disconnectKit, {});
  const names = (forms ?? []).filter((f) => link.forms.includes(f.id)).map((f) => f.name);
  const from = link.everyone ? "anyone in Kit" : names.length ? names.join(", ") : `${link.forms.length} ${link.forms.length === 1 ? "form" : "forms"}`;
  return (
    <>
      {link.account_name && <p className="mt-2 text-sm text-muted-foreground">Kit account: {link.account_name}</p>}
      {link.problem && PROBLEMS[link.problem] && <p role="alert" className="mt-2 rounded-md bg-warn/12 px-3 py-2 text-sm text-foreground">{PROBLEMS[link.problem]}</p>}
      {link.started_at && !picking ? (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            Everyone on your Fans list goes to Kit. Coming here from Kit: <strong className="font-medium text-foreground">{from}</strong>. It checks every few minutes, so a new fan can take about 10 minutes to show up on both.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">Names and emails are shared. Mobiles and cities stay here. Send each email from one place only, or fans get it twice.</p>
        </>
      ) : (
        <PickForms link={link} forms={forms} onDone={() => setPicking(false)} />
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {link.started_at && (
          <button type="button" onClick={() => setPicking(!picking)} className="rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-foreground/[0.045]">
            {picking ? "Keep it as it is" : "Change who comes over"}
          </button>
        )}
        <form action={disconnect}>
          <button type="submit" disabled={stopping} className="rounded-md px-3 py-2 text-sm text-destructive hover:bg-destructive/10 disabled:opacity-60">
            {stopping ? "Disconnecting…" : "Disconnect"}
          </button>
        </form>
      </div>
      <Problem text={stop.error} />
    </>
  );
}

function PickForms({ link, forms, onDone }: { link: KitLink; forms: KitForm[] | null; onDone: () => void }) {
  const [everyone, setEveryone] = useState(link.everyone);
  const [state, action, pending] = useActionState<KitState, FormData>(async (before, data) => {
    const r = await chooseForms(before, data);
    if (!r.error) onDone();
    return r;
  }, {});
  if (!forms) return <Problem text="Kit didn't answer, so your forms can't be shown. Refresh the page to try again." />;
  return (
    <form action={action} className="mt-3">
      <fieldset>
        <legend className="text-sm font-medium">Who should come from Kit to your Fans list?</legend>
        <p className="mt-1 text-sm text-muted-foreground">Tick the forms your fans use. Leave out any that aren&apos;t for fans, like a form for customers or other artists.</p>
        <div className="mt-3 space-y-2">
          {forms.map((f) => (
            <label key={f.id} className={`flex items-center gap-2 text-sm ${everyone ? "text-muted-foreground/60" : ""}`}>
              <input type="checkbox" name="form" value={f.id} defaultChecked={link.forms.includes(f.id)} disabled={everyone} className="size-4 accent-foreground" />
              {f.name}
            </label>
          ))}
          <label className="flex items-center gap-2 border-t border-border pt-2 text-sm">
            <input type="checkbox" name="everyone" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} className="size-4 accent-foreground" />
            Everyone in my Kit account
          </label>
        </div>
      </fieldset>
      {!link.started_at && <p className="mt-3 text-sm text-muted-foreground">When you press the button, everyone on your Fans list is also added to Kit. No emails are sent from here.</p>}
      <button type="submit" disabled={pending} className={`mt-3 ${main}`}>
        {pending ? "Saving…" : link.started_at ? "Save" : "Start syncing"}
      </button>
      <Problem text={state.error} />
    </form>
  );
}
