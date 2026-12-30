import "server-only";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// The signed-in artist's fans (RLS: their own only), newest first. All of them:
// Supabase gives at most 1000 rows a request, so it asks until there are no more.
// Throws if a request fails, so a short list never passes for the whole one.

const PAGE = 1000;

export type FanRow = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  funnel: string | null;
  joinedAt: string;
  unsubscribedAt: string | null;
  reachable: boolean; // false: their address doesn't exist
  consent: string;
};

export async function listMyFans(): Promise<FanRow[]> {
  await io();
  const supabase = await createClient();
  const page = (from: number) =>
    supabase
      .from("fan_contacts")
      .select("id, email, name, phone, city, source, opted_in_at, unsubscribed_at, email_status, consent_text, funnels(name), unlock_funnels(song_title)")
      .order("opted_in_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
  const rows: NonNullable<Awaited<ReturnType<typeof page>>["data"]> = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from);
    if (error) throw new Error(`fans: ${error.code}`);
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    phone: r.phone,
    city: r.city,
    funnel: (r.funnels as unknown as { name: string } | null)?.name ?? (r.unlock_funnels as unknown as { song_title: string } | null)?.song_title ?? (r.source === "import" ? "Added by you" : r.source === "kit" ? "Kit" : null),
    joinedAt: r.opted_in_at,
    unsubscribedAt: r.unsubscribed_at,
    reachable: r.email_status === "ok",
    consent: r.consent_text,
  }));
}
