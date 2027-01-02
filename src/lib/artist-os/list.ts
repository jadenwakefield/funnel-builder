import type { SupabaseClient } from "@supabase/supabase-js";
import { countryName } from "../room/cities.ts";
import { countries } from "../phone.ts";
import { countryOfFan } from "../where.ts";
import { brought } from "./fans.ts";

// An artist's sign-ups, a page at a time, for the Sign-ups tab in Artist OS
// (docs/ARTIST-OS-SIGN-IN.md, "Sign-ups"). The same people the count counts:
// not unsubscribed, and the address works. Read only. No Next imports, so the
// tests run this same code against the local database.

export const LIST_PAGE = 50;
const MOST_PAGES = 2000;

export type SignUp = {
  id: string;
  name: string | null;
  email: string | null; // only when there's no name: otherwise it stays here
  city: string | null; // the town they typed
  country: string | null; // its name: what they picked, or what their mobile or town says
  from: string | null; // the page they joined on, or how the artist brought them in
  at: string;
  brought: boolean; // added from a list, so "at" isn't the day they joined
};
export type SignUps = { linked: false } | { linked: true; total: number; fans: SignUp[] };

// What they typed goes inside a filter, so only what a name, town or email can hold.
export const searchFor = (q: unknown) => (typeof q === "string" ? q.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}@.+' -]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) : "");
export const pageFor = (n: unknown) => (Number.isInteger(n) && (n as number) >= 0 && (n as number) < MOST_PAGES ? (n as number) : 0);

type Row = { id: string; email: string; name: string | null; city: string | null; country: string | null; phone: string | null; source: string; opted_in_at: string; created_at: string; funnels: { name: string } | null; unlock_funnels: { song_title: string } | null };

// Throws if any read fails, so a failure is never taken for "nobody".
export async function signUps(admin: SupabaseClient, artistOsUserId: string, q: string, page: number): Promise<SignUps> {
  const link = await admin.from("artist_os_links").select("user_id").eq("artist_os_user_id", artistOsUserId).maybeSingle();
  if (link.error) throw new Error(`link ${link.error.code}`);
  if (!link.data) return { linked: false };

  let ask = admin
    .from("fan_contacts")
    .select("id, email, name, city, country, phone, source, opted_in_at, created_at, funnels(name), unlock_funnels(song_title)", { count: "exact" })
    .eq("artist_id", link.data.user_id)
    .is("unsubscribed_at", null)
    .eq("email_status", "ok");
  if (q) {
    const lands = q.length < 3 ? [] : countries().filter((c) => c.name.toLowerCase().includes(q.toLowerCase())).map((c) => c.id);
    ask = ask.or([...["name", "email", "city"].map((c) => `${c}.ilike."%${q}%"`), ...(lands.length ? [`country.in.(${lands.join()})`] : [])].join());
  }
  const { data, count, error } = await ask
    .order("opted_in_at", { ascending: false })
    .order("id")
    .range(page * LIST_PAGE, (page + 1) * LIST_PAGE - 1)
    .returns<Row[]>();
  if (error?.code === "PGRST103") return { linked: true, total: count ?? 0, fans: [] }; // a page past the end
  if (error || count == null) throw new Error(`list ${error?.code ?? "no count"}`);
  return {
    linked: true,
    total: count,
    fans: data.map((r) => {
      const code = countryOfFan(r);
      const country = code && countryName(code);
      const city = r.city?.trim() || null;
      return {
        id: r.id,
        name: r.name?.trim() || null,
        email: r.name?.trim() ? null : r.email,
        city: city?.toLowerCase() === country?.toLowerCase() ? null : city, // some type their country in the town box
        country,
        from: r.funnels?.name ?? r.unlock_funnels?.song_title ?? (r.source === "import" ? "Added by you" : r.source === "kit" ? "Kit" : null),
        at: r.opted_in_at,
        brought: brought(r),
      };
    }),
  };
}
