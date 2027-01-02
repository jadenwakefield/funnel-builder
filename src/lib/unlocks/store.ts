import "server-only";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { PageRow } from "@/unlock/config";
import type { Offer } from "@/unlock/flow";
import { UUID } from "@/unlock/forms";

// The signed-in artist's offers and unlock pages (RLS: their own only).
// Each read starts with `await io()`: per-request, never prerendered.

const OFFER = "id, kind, name, description, price_cents, image_url, download_url, service_note, printful_variant_id, handling_cents";
const PAGE = "id, artist_id, slug, status, artist_name, song_title, label, audio_url, listen_seconds, pixel_id, free_offer_id, gift_offer_id, upsell_offer_id, bump_offer_ids";

export async function listMyOffers(): Promise<Offer[]> {
  await io();
  const { data, error } = await (await createClient()).from("unlock_offers").select(OFFER).order("created_at");
  if (error) throw new Error(`offers: ${error.message}`);
  return data as Offer[];
}

export async function myOffer(id: string): Promise<Offer | null> {
  await io();
  if (!UUID.test(id)) return null;
  const { data, error } = await (await createClient()).from("unlock_offers").select(OFFER).eq("id", id).maybeSingle();
  if (error) throw new Error(`offer: ${error.message}`);
  return data as Offer | null;
}

// Which unlock pages each offer is on, by the song's name.
export async function offersInUse(): Promise<Map<string, string[]>> {
  await io();
  const { data, error } = await (await createClient()).from("unlock_funnels").select("song_title, free_offer_id, gift_offer_id, upsell_offer_id, bump_offer_ids").order("created_at");
  if (error) throw new Error(`offers in use: ${error.message}`);
  const on = new Map<string, string[]>();
  for (const p of data ?? []) for (const id of new Set([p.free_offer_id, p.gift_offer_id, p.upsell_offer_id, ...(p.bump_offer_ids ?? [])])) if (id) on.set(id, [...(on.get(id) ?? []), p.song_title]);
  return on;
}

export type PageSummary = { id: string; slug: string; songTitle: string; live: boolean; fans: number };

export async function listMyPages(): Promise<PageSummary[]> {
  await io();
  const { data, error } = await (await createClient()).from("unlock_funnels").select("id, slug, song_title, status, fan_contacts(count)").order("created_at");
  if (error) throw new Error(`pages: ${error.message}`);
  return (data ?? []).map((p) => ({ id: p.id, slug: p.slug, songTitle: p.song_title, live: p.status === "live", fans: (p.fan_contacts as unknown as { count: number }[])[0]?.count ?? 0 }));
}

export async function myPage(id: string): Promise<PageRow | null> {
  await io();
  if (!UUID.test(id)) return null;
  const { data, error } = await (await createClient()).from("unlock_funnels").select(PAGE).eq("id", id).maybeSingle();
  if (error) throw new Error(`page: ${error.message}`);
  return data as PageRow | null;
}

// The artist's display name, to prefill a new page.
export async function myName(): Promise<string> {
  await io();
  const { data } = await (await createClient()).from("profiles").select("display_name").maybeSingle();
  return (data?.display_name as string | null) ?? "";
}
