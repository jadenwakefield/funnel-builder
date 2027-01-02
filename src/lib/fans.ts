import "server-only";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { countryOfFan } from "@/lib/where";

// The signed-in artist's fans (RLS: their own only), newest first. All of them:
// Supabase gives at most 1000 rows a request, so it asks until there are no more.
// Throws if a request fails, so a short list never passes for the whole one.

const PAGE = 1000;

export type FanRow = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  code: string | null; // their country as two letters, from whatever they told us (src/lib/where.ts)
  country: string | null; // the same, by name
  city: string | null;
  funnel: string | null;
  joinedAt: string;
  unsubscribedAt: string | null;
  reachable: boolean; // false: their address doesn't exist
  makesMusic: boolean;
  consent: string;
};

type Row = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  source: string;
  opted_in_at: string;
  unsubscribed_at: string | null;
  email_status: string;
  consent_text: string;
  funnels: { name: string } | null;
  unlock_funnels: { song_title: string } | null;
  makes_music_at?: string | null;
  country?: string | null;
};

export async function listMyFans(): Promise<FanRow[]> {
  await io();
  const supabase = await createClient();
  let newer = ", makes_music_at, country"; // not there before database updates 0023 and 0024
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const page = (from: number) =>
    supabase
      .from("fan_contacts")
      .select(`id, email, name, phone, city, source, opted_in_at, unsubscribed_at, email_status, consent_text, funnels(name), unlock_funnels(song_title)${newer}`)
      .order("opted_in_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1)
      .returns<Row[]>();
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from);
    if (error?.code === "42703" && newer) {
      newer = "";
      from = -PAGE; // start over
      continue;
    }
    if (error) throw new Error(`fans: ${error.code}`);
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows.map((r) => {
    const code = countryOfFan(r);
    return {
    id: r.id,
    email: r.email,
    name: r.name,
    phone: r.phone,
    code,
    country: code ? (names.of(code) ?? code) : null,
    city: r.city,
    funnel: r.funnels?.name ?? r.unlock_funnels?.song_title ?? (r.source === "import" ? "Added by you" : r.source === "kit" ? "Kit" : null),
    joinedAt: r.opted_in_at,
    unsubscribedAt: r.unsubscribed_at,
    reachable: r.email_status === "ok",
    makesMusic: !!r.makes_music_at,
    consent: r.consent_text,
    };
  });
}
