import "server-only";
import { cache } from "react";
import { io } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { platformStripe } from "@/lib/connect/stripe";
import { planOffers, type Offer, type Picks, type Plan } from "./flow";
import { log } from "./log";

// One artist's unlock page, from the database (unlock_funnels and
// unlock_offers, migration 0007). Keys are never stored there: payments use
// the platform's Stripe key acting on the artist's own connected account.

export type UnlockPage = {
  id: string;
  artistId: string;
  slug: string;
  live: boolean; // false: a draft, seen only by the artist
  songTitle: string;
  artist: string;
  label: string;
  audioUrl: string;
  listenSeconds: number;
  pixelId: string;
  plan: Plan;
  pay: Pay | null; // null: nothing on this page takes a payment
};

export type Pay = { account: string; publishableKey: string };

// What the browser may see before buying: no download links or printer ids.
export type PublicOffer = Pick<Offer, "id" | "kind" | "name" | "description" | "image_url" | "price_cents" | "handling_cents">;
export type PublicPage = Pick<UnlockPage, "slug" | "songTitle" | "artist" | "label" | "audioUrl" | "listenSeconds" | "pixelId" | "pay"> & {
  giftName: string | null;
  item: PublicOffer | null;
  bumps: PublicOffer[];
  upsell: PublicOffer | null;
};

const publicOffer = (o: Offer): PublicOffer => ({
  id: o.id,
  kind: o.kind,
  name: o.name,
  description: o.description,
  image_url: o.image_url,
  price_cents: o.price_cents,
  handling_cents: o.handling_cents,
});

export function publicPage(p: UnlockPage): PublicPage {
  return {
    slug: p.slug,
    songTitle: p.songTitle,
    artist: p.artist,
    label: p.label,
    audioUrl: p.audioUrl,
    listenSeconds: p.listenSeconds,
    pixelId: p.pixelId,
    pay: p.pay,
    giftName: p.plan.gift?.name ?? null,
    item: p.plan.item && publicOffer(p.plan.item),
    bumps: p.plan.bumps.map(publicOffer),
    upsell: p.plan.upsell && publicOffer(p.plan.upsell),
  };
}

// The artist's own Stripe account, if it can take payments right now.
export async function paymentsFor(artistId: string): Promise<(Pay & { live: boolean }) | null> {
  const platform = platformStripe();
  const pk = (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "").trim();
  if (!platform.ok) return null;
  if (!pk.startsWith(platform.live ? "pk_live_" : "pk_test_")) {
    log("publishable_key", { problem: "missing, or a different mode from the secret key" }, "error");
    return null;
  }
  const { data, error } = await admin().from("artist_connections").select("stripe_account_id, stripe_charges_enabled").eq("artist_id", artistId).maybeSingle();
  if (error) throw new Error(`connection: ${error.message}`);
  if (!data?.stripe_account_id || !data.stripe_charges_enabled) return null;
  return { account: data.stripe_account_id, publishableKey: pk, live: platform.live };
}

// Merch waits for each artist's own Printful (phase D). Until then only the
// pretend printer, for testing, and never with real money.
export function mockPrinter(): boolean {
  return (process.env.UNLOCK_FULFILMENT ?? "").trim() === "mock" && !(process.env.STRIPE_SECRET_KEY ?? "").includes("_live_");
}

const OFFER = "id, kind, name, description, price_cents, image_url, download_url, service_note, printful_variant_id, handling_cents";
const PAGE = "id, artist_id, slug, status, artist_name, song_title, label, audio_url, listen_seconds, pixel_id, free_offer_id, gift_offer_id, upsell_offer_id, bump_offer_ids";

export type PageRow = {
  id: string;
  artist_id: string;
  slug: string;
  status: "draft" | "live";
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

function admin() {
  const c = createAdminClient();
  if (!c) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return c;
}

export function picksFrom(row: PageRow, offers: Offer[]): Picks {
  const by = (id: string | null) => offers.find((o) => o.id === id) ?? null;
  return { free: by(row.free_offer_id), gift: by(row.gift_offer_id), upsell: by(row.upsell_offer_id), bumps: row.bump_offer_ids.map(by).filter((o): o is Offer => !!o) };
}

// What this page would show fans right now, and the payment details if used.
export async function planFor(artistId: string, picks: Picks): Promise<{ plan: Plan; pay: Pay | null; testMode: boolean }> {
  const sells = picks.free?.kind === "physical" || picks.bumps.length > 0 || !!picks.upsell;
  const p = sells ? await paymentsFor(artistId) : null;
  const plan = planOffers(picks, { payments: !!p, printer: mockPrinter() });
  const used = !!p && (!!plan.item || plan.bumps.length > 0);
  return { plan, pay: used ? { account: p.account, publishableKey: p.publishableKey } : null, testMode: used && !p.live };
}

// A live page for anyone; a draft only for the artist it belongs to.
async function load(column: "slug" | "id", value: string): Promise<UnlockPage | null> {
  await io(); // a per-request read: the Supabase client reads the clock
  const db = admin();
  const { data, error } = await db.from("unlock_funnels").select(PAGE).eq(column, value).maybeSingle();
  if (error) throw new Error(`page: ${error.message}`);
  const row = data as PageRow | null;
  if (!row?.audio_url) return null;
  if (row.status !== "live") {
    const {
      data: { user },
    } = await (await createClient()).auth.getUser();
    if (user?.id !== row.artist_id) return null;
  }
  const ids = [row.free_offer_id, row.gift_offer_id, row.upsell_offer_id, ...row.bump_offer_ids].filter((id): id is string => !!id);
  let offers: Offer[] = [];
  if (ids.length) {
    const r = await db.from("unlock_offers").select(OFFER).eq("artist_id", row.artist_id).in("id", ids);
    if (r.error) throw new Error(`offers: ${r.error.message}`);
    offers = r.data as Offer[];
  }
  const { plan, pay } = await planFor(row.artist_id, picksFrom(row, offers));
  return {
    id: row.id,
    artistId: row.artist_id,
    slug: row.slug,
    live: row.status === "live",
    songTitle: row.song_title,
    artist: row.artist_name,
    label: row.label,
    audioUrl: row.audio_url,
    listenSeconds: row.listen_seconds,
    pixelId: row.pixel_id ?? "",
    plan,
    pay,
  };
}

export const pageBySlug = cache(async (slug: string) => (/^[a-z0-9-]{2,60}$/.test(slug) ? load("slug", slug) : null));
export const pageById = cache(async (id: string | null) => (id ? load("id", id) : null));
