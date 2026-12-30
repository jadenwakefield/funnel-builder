"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { savePage } from "@/app/actions/unlocks";
import { Field, field, FileField, primary, Section } from "@/lib/unlocks/ui";
import type { PageRow } from "@/unlock/config";
import type { OfferKind } from "@/unlock/flow";
import { formatMoney } from "@/unlock/money";

type Choice = { id: string; kind: OfferKind; name: string; priceCents: number };
type Free = "none" | "digital" | "physical";

const FREE: { value: Free; label: string; hint: string }[] = [
  { value: "none", label: "Nothing yet", hint: "Just collect emails. You can add something later." },
  { value: "digital", label: "A free download", hint: "They get it as soon as they enter their email." },
  { value: "physical", label: "A free physical item", hint: "The item is free, they pay the shipping." },
];

export function PageForm({ page, offers, artistName, base }: { page: PageRow | null; offers: Choice[]; artistName: string; base: string }) {
  const [state, save, saving] = useActionState(savePage.bind(null, page?.id ?? null), {});
  const [dirty, setDirty] = useState(false);
  const startFree = offers.find((o) => o.id === page?.free_offer_id)?.kind;
  const [free, setFree] = useState<Free>(startFree === "digital" || startFree === "physical" ? startFree : "none");
  const [sell, setSell] = useState(!!page && (page.bump_offer_ids.length > 0 || !!page.upsell_offer_id));

  const downloads = offers.filter((o) => o.kind === "digital");
  const items = offers.filter((o) => o.kind === "physical");
  const priced = offers.filter((o) => o.priceCents > 0);

  return (
    <form
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setDirty(false);
        startTransition(() => save(fd));
      }}
      className="space-y-4"
    >
      <Section title="The song">
        <Field label="Song title">
          <input name="song_title" required maxLength={120} defaultValue={page?.song_title} className={field} />
        </Field>
        <Field label="Artist name">
          <input name="artist_name" required maxLength={80} defaultValue={page?.artist_name ?? artistName} className={field} />
        </Field>
        <Field label="Small line above the title (optional)">
          <input name="label" maxLength={60} defaultValue={page?.label ?? "Unreleased"} className={field} />
        </Field>
        <FileField
          name="audio_url"
          label="Song snippet"
          hint="MP3 or M4A, up to 4 MB (about 2 minutes). Or paste a direct link to the file."
          accept="audio/mpeg,audio/mp4,.mp3,.m4a"
          defaultValue={page?.audio_url ?? ""}
          onUploaded={() => setDirty(true)}
        />
        <Field label="Seconds to listen before the email box opens">
          <input name="listen_seconds" type="number" min={5} max={300} required defaultValue={page?.listen_seconds ?? 30} className={field} />
        </Field>
      </Section>

      <Section title="Web address">
        <Field label="Your link" hint={`${base || "The builder's address"}/unlock/your-choice`}>
          <input name="slug" required minLength={2} maxLength={60} defaultValue={page?.slug} className={field} placeholder="my-song" autoCapitalize="none" spellCheck={false} />
        </Field>
      </Section>

      <Section title="What do fans get for free?">
        <fieldset className="space-y-2">
          <legend className="sr-only">What fans get for free</legend>
          {FREE.map((f) => (
            <label key={f.value} className="block cursor-pointer rounded-md border border-input p-3 transition-colors hover:border-foreground/30 has-checked:border-foreground/60 has-checked:bg-foreground/[0.06] has-focus-visible:ring-2 has-focus-visible:ring-ring/40">
              <input type="radio" name="free_mode" value={f.value} checked={free === f.value} onChange={() => setFree(f.value)} className="mr-2 accent-primary" />
              <span className="text-sm font-medium">{f.label}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{f.hint}</span>
            </label>
          ))}
        </fieldset>
        {free === "digital" && <Pick name="free_digital_id" label="Which download?" choices={downloads} value={page?.free_offer_id} empty="You don't have any downloads yet." />}
        {free === "physical" && (
          <>
            <Pick name="free_physical_id" label="Which item?" choices={items} value={page?.free_offer_id} empty="You don't have any physical items yet." />
            {downloads.length > 0 && <Pick name="gift_offer_id" label="Free download for their email as well (optional)" choices={downloads} value={page?.gift_offer_id} none="No extra gift" empty="" />}
          </>
        )}
      </Section>

      <Section title="Sell something as well?" hint="Optional. Shown after the email, and paid into your own Stripe.">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={sell} onChange={(e) => setSell(e.target.checked)} className="size-4 accent-primary" />
          Yes, offer paid extras
        </label>
        {sell &&
          (priced.length ? (
            <>
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium">Add-ons, tick boxes at the checkout (up to 3)</legend>
                {priced.map((o) => (
                  <label key={o.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="bump_offer_ids" value={o.id} defaultChecked={page?.bump_offer_ids.includes(o.id)} className="size-4 accent-primary" />
                    <span className="flex-1">{o.name}</span>
                    <span className="text-muted-foreground">{formatMoney(o.priceCents)}</span>
                  </label>
                ))}
              </fieldset>
              <Pick name="upsell_offer_id" label="One-click upsell, right after they pay (optional)" choices={priced.filter((o) => o.kind !== "physical")} value={page?.upsell_offer_id} none="No upsell" empty="" />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nothing has a price yet.{" "}
              <Link href="/offers" className="underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
                Add an offer with a price
              </Link>{" "}
              first.
            </p>
          ))}
      </Section>

      <Section title="Tracking">
        <Field label="Meta Pixel id (optional)" hint="If you use it, mention the Pixel in your privacy policy.">
          <input name="pixel_id" inputMode="numeric" defaultValue={page?.pixel_id ?? ""} className={field} />
        </Field>
      </Section>

      <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl bg-popover px-4 py-3 shadow-xl ring-1 ring-foreground/10">
        <button type="submit" disabled={saving} className={primary}>
          {saving ? "Saving…" : page ? "Save changes" : "Create page"}
        </button>
        {state.error ? (
          <p role="alert" className="min-w-0 flex-1 text-sm text-destructive">
            {state.error}
          </p>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {dirty ? (page?.status === "live" ? "Not saved yet. Saving updates the live page." : "Not saved yet.") : state.saved && !saving ? "Saved." : ""}
          </p>
        )}
      </div>
    </form>
  );
}

function Pick({ name, label, choices, value, none, empty }: { name: string; label: string; choices: Choice[]; value: string | null | undefined; none?: string; empty: string }) {
  if (!choices.length && empty) {
    return (
      <p className="text-sm text-muted-foreground">
        {empty}{" "}
        <Link href="/offers/new" className="underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
          Add one in Offers
        </Link>
        , or choose &quot;Nothing yet&quot;.
      </p>
    );
  }
  return (
    <Field label={label}>
      <select name={name} defaultValue={value && choices.some((c) => c.id === value) ? value : ""} className={field}>
        <option value="">{none ?? "Choose…"}</option>
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
