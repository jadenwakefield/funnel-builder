"use client";

import { startTransition, useActionState, useState } from "react";
import { deleteOffer, saveOffer } from "@/app/actions/unlocks";
import { danger, Field, field, primary, Section } from "@/lib/unlocks/ui";
import type { Offer, OfferKind } from "@/unlock/flow";
import { Picture } from "./Picture";

const KINDS: { value: OfferKind; label: string; hint: string }[] = [
  { value: "digital", label: "Download", hint: "Stems, a sample pack, a PDF, an unreleased track" },
  { value: "physical", label: "Physical item", hint: "A shirt, a vinyl, a poster. The fan pays shipping" },
  { value: "service", label: "Service", hint: "A feedback call, a mix review, a shout-out" },
];

const dollars = (cents: number | undefined) => (cents ? (cents / 100).toFixed(2) : "");

export function OfferForm({ offer, start = "digital" }: { offer: Offer | null; start?: OfferKind }) {
  const [state, save, saving] = useActionState(saveOffer.bind(null, offer?.id ?? null), {});
  const [kind, setKind] = useState<OfferKind>(offer?.kind ?? start);

  return (
    // onSubmit rather than action=: React clears the boxes after an action, and
    // a mistake in one box shouldn't lose what's typed in the others.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => save(fd));
      }}
      className="grid max-w-5xl items-start gap-x-8 gap-y-6 md:grid-cols-[20rem_minmax(0,1fr)]"
    >
      <Picture name="image_url" defaultValue={offer?.image_url ?? ""} />
      <div className="space-y-5">
        <Section title="What is it?">
          <fieldset className="grid gap-2 sm:grid-cols-3">
            <legend className="sr-only">Kind of offer</legend>
            {KINDS.map((k) => (
              <label
                key={k.value}
                className="cursor-pointer rounded-md border border-input p-3 transition-colors hover:border-foreground/30 has-checked:border-foreground/60 has-checked:bg-foreground/[0.06] has-focus-visible:ring-2 has-focus-visible:ring-ring/40"
              >
                <input type="radio" name="kind" value={k.value} checked={kind === k.value} onChange={() => setKind(k.value)} className="mr-2 accent-primary" />
                <span className="text-sm font-medium">{k.label}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{k.hint}</span>
              </label>
            ))}
          </fieldset>
          <Field label="Name">
            <input name="name" required maxLength={120} defaultValue={offer?.name} className={field} />
          </Field>
          <Field label="Description (optional)">
            <textarea name="description" rows={3} maxLength={600} defaultValue={offer?.description} className={field} />
          </Field>
          <Field label="Price in US dollars (optional)" hint="Only used when you sell it as an add-on or upsell. Leave it empty if you only give it away.">
            <input name="price" inputMode="decimal" defaultValue={dollars(offer?.price_cents)} className={field} placeholder="9.50" />
          </Field>
        </Section>

        {kind === "digital" && (
          <Section title="The download" hint="Fans only get this link once they've unlocked or paid for it.">
            <Field label="Download link" hint="Dropbox, Google Drive or similar. Make sure anyone with the link can open it.">
              <input name="download_url" type="url" required defaultValue={offer?.download_url ?? ""} className={field} placeholder="https://…" />
            </Field>
          </Section>
        )}
        {kind === "service" && (
          <Section title="After they buy">
            <Field label="What happens next">
              <textarea name="service_note" rows={3} required maxLength={600} defaultValue={offer?.service_note ?? ""} className={field} placeholder="I'll email you within 2 days to book a time." />
            </Field>
          </Section>
        )}
        {kind === "physical" && (
          <Section title="Sending it" hint="Printful isn't connected to the builder yet. You can set this up now, but fans won't see it until it is.">
            <Field label="Printful variant number (optional for now)">
              <input name="printful_variant_id" inputMode="numeric" defaultValue={offer?.printful_variant_id ?? ""} className={field} />
            </Field>
            <Field label="Handling fee in US dollars (optional)" hint="Added to shipping, for example to cover the cost of a free item.">
              <input name="handling" inputMode="decimal" defaultValue={dollars(offer?.handling_cents)} className={field} placeholder="2.50" />
            </Field>
          </Section>
        )}

        {state.error && (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {state.error}
          </p>
        )}
        <div className="flex items-center gap-2">
          <button type="submit" disabled={saving} className={primary}>
            {saving ? "Saving…" : offer ? "Save" : "Add it"}
          </button>
          {offer && (
            <button
              type="button"
              className={danger}
              onClick={() => {
                if (window.confirm(`Delete "${offer.name}"? It comes off any page using it. People who already bought it keep their link.`)) startTransition(() => deleteOffer(offer.id));
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
