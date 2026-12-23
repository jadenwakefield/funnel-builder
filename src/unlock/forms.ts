import { dollarsToCents } from "./money.ts";
import type { OfferKind } from "./flow.ts";

// Checks what the artist types in the Offers and Unlock page forms, and
// returns only the columns the database expects. Pure, so it's unit tested.

export type Fields = (name: string) => string; // "" when a field is missing
type Out<T> = { ok: true; value: T } | { ok: false; error: string };
const bad = (error: string) => ({ ok: false as const, error });

const HTTPS = /^https:\/\/[^\s]+$/;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Uploaded files live on the builder's own storage, which is http on this
// computer. Any other link must be https.
const fileLink = (v: string, storage: string) => HTTPS.test(v) || (!!storage && v.startsWith(`${storage}/storage/v1/object/public/media/`));

export type OfferValues = {
  kind: OfferKind;
  name: string;
  description: string;
  price_cents: number;
  image_url: string | null;
  download_url: string | null;
  service_note: string | null;
  printful_variant_id: string | null;
  handling_cents: number;
};

export function readOffer(f: Fields, storage: string): Out<OfferValues> {
  const kind = f("kind");
  if (kind !== "physical" && kind !== "digital" && kind !== "service") return bad("Pick what kind of offer it is.");
  const name = f("name");
  if (!name || name.length > 120) return bad("Give the offer a name (up to 120 characters).");
  const description = f("description");
  if (description.length > 600) return bad("Keep the description under 600 characters.");

  const price = f("price") ? dollarsToCents(f("price")) : 0;
  if (price === null) return bad("Write the price like 9 or 9.50.");
  if (price !== 0 && price < 50) return bad("The lowest price Stripe allows is 0.50.");
  if (price > 1_000_000) return bad("The highest price is 10000.");

  const image = f("image_url");
  if (image && !fileLink(image, storage)) return bad("The picture must be a link starting with https://.");

  const v: OfferValues = { kind, name, description, price_cents: price, image_url: image || null, download_url: null, service_note: null, printful_variant_id: null, handling_cents: 0 };
  if (kind === "digital") {
    if (!HTTPS.test(f("download_url"))) return bad("Add the download link. It must start with https://.");
    v.download_url = f("download_url");
  } else if (kind === "service") {
    const note = f("service_note");
    if (!note || note.length > 600) return bad("Say what happens after they buy (up to 600 characters).");
    v.service_note = note;
  } else {
    const variant = f("printful_variant_id");
    if (variant && !/^\d{1,15}$/.test(variant)) return bad("The Printful variant is a number.");
    const handling = f("handling") ? dollarsToCents(f("handling")) : 0;
    if (handling === null || handling > 100_000) return bad("Write the handling fee like 2 or 2.50.");
    v.printful_variant_id = variant || null;
    v.handling_cents = handling;
  }
  return { ok: true, value: v };
}

export type PageValues = {
  slug: string;
  artist_name: string;
  song_title: string;
  label: string;
  audio_url: string | null;
  listen_seconds: number;
  pixel_id: string | null;
  free_offer_id: string | null;
  gift_offer_id: string | null;
  upsell_offer_id: string | null;
  bump_offer_ids: string[];
};

const RESERVED = ["api", "claim", "offer", "thanks"];

// `kinds` is the artist's own offers, so a pick that isn't theirs, or is the
// wrong kind for its slot, is refused.
export function readPage(f: Fields, bumps: string[], kinds: Map<string, OfferKind>, storage: string): Out<PageValues> {
  const song = f("song_title");
  if (!song || song.length > 120) return bad("Add the song title (up to 120 characters).");
  const artist = f("artist_name");
  if (!artist || artist.length > 80) return bad("Add your artist name (up to 80 characters).");
  const slug = f("slug").toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 60) return bad("The web address can only use a to z, 0 to 9 and single dashes (2 to 60 characters).");
  if (RESERVED.includes(slug)) return bad(`"${slug}" is used by the builder. Pick another web address.`);
  const label = f("label");
  if (label.length > 60) return bad("Keep the small line above the title under 60 characters.");
  const audio = f("audio_url");
  if (audio && !fileLink(audio, storage)) return bad("The song snippet must be an upload or a link starting with https://.");
  const seconds = Number(f("listen_seconds") || "30");
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 300) return bad("Listening time is a whole number from 5 to 300 seconds.");
  const pixel = f("pixel_id");
  if (pixel && !/^\d{5,20}$/.test(pixel)) return bad("The Meta Pixel id is a number, 5 to 20 digits.");

  // "What's free" decides which pickers count, so a leftover choice in a
  // hidden picker is never saved.
  const mode = f("free_mode") || "none";
  if (mode !== "none" && mode !== "digital" && mode !== "physical") return bad("Pick what fans get for free.");
  let free: string | null = null;
  let gift: string | null = null;
  if (mode !== "none") {
    free = f(mode === "digital" ? "free_digital_id" : "free_physical_id");
    if (kinds.get(free) !== mode) return bad(mode === "digital" ? "Pick the free download, or choose \"Nothing yet\"." : "Pick the free physical item, or choose \"Nothing yet\".");
    if (mode === "physical" && f("gift_offer_id")) {
      gift = f("gift_offer_id");
      if (kinds.get(gift) !== "digital") return bad("The email gift must be one of your downloads.");
    }
  }
  const unique = [...new Set(bumps)];
  if (unique.length > 3) return bad("Pick up to 3 add-ons.");
  if (unique.some((b) => !kinds.has(b))) return bad("One of those add-ons isn't in your offers any more. Reload the page.");
  if (free && unique.includes(free)) return bad("The free offer can't also be a paid add-on.");
  const upsell = f("upsell_offer_id") || null;
  if (upsell) {
    const k = kinds.get(upsell);
    if (!k) return bad("That upsell isn't in your offers any more. Reload the page.");
    if (k === "physical") return bad("The upsell can be a download or a service, not a physical item.");
    if (upsell === free || upsell === gift || unique.includes(upsell)) return bad("The upsell must be different from the other offers on the page.");
  }
  return {
    ok: true,
    value: { slug, artist_name: artist, song_title: song, label, audio_url: audio || null, listen_seconds: seconds, pixel_id: pixel || null, free_offer_id: free, gift_offer_id: gift, upsell_offer_id: upsell, bump_offer_ids: unique },
  };
}
