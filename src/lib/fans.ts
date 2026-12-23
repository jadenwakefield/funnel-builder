import "server-only";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// The signed-in artist's fans (RLS: their own only), newest first.

export type FanRow = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  funnel: string | null;
  joinedAt: string;
  unsubscribedAt: string | null;
  consent: string;
};

export async function listMyFans(): Promise<FanRow[]> {
  await io();
  const supabase = await createClient();
  const { data } = await supabase
    .from("fan_contacts")
    .select("id, email, name, phone, city, opted_in_at, unsubscribed_at, consent_text, funnels(name), unlock_funnels(song_title)")
    .order("opted_in_at", { ascending: false })
    .limit(5000);
  return (data ?? []).map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    phone: r.phone,
    city: r.city,
    funnel: (r.funnels as unknown as { name: string } | null)?.name ?? (r.unlock_funnels as unknown as { song_title: string } | null)?.song_title ?? null,
    joinedAt: r.opted_in_at,
    unsubscribedAt: r.unsubscribed_at,
    consent: r.consent_text,
  }));
}
