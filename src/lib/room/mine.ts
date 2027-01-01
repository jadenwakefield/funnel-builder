import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { joined } from "@/lib/artist-os/joined";
import { mySender } from "@/lib/mail/store";
import { createAdminClient } from "@/lib/supabase/admin";
import { cityFrom } from "./cities";
import { artistHere, ask } from "./run";

// The signed-in artist's own room, for their pages.

export type MyRoom = { artist: string; name: string; settings: { name: string; welcome: string; open: boolean; fansTalk: boolean } | null };

export async function myRoom(): Promise<MyRoom> {
  await io();
  const artist = await artistHere();
  if (!artist) redirect("/login");
  const [{ data, error }, { sender }, from] = await Promise.all([createAdminClient()!.from("rooms").select("name, welcome, open, fans_talk").eq("artist_id", artist).maybeSingle(), mySender(), joined()]);
  if (error) throw new Error(`my room: ${error.code}`);
  return { artist, name: sender?.from_name || from?.menu.name || "You", settings: data && { name: data.name, welcome: data.welcome, open: data.open, fansTalk: data.fans_talk } };
}

// Where everyone on their list is, as far as anyone has said. Towns we don't know are left off.
export async function listTowns(artist: string): Promise<Record<string, number>> {
  const out = await ask<{ city: string; country: string | null; fans: number }[]>("room_list_towns", { p_artist: artist });
  const towns: Record<string, number> = {};
  for (const r of out.ok ? out.data : []) {
    const id = cityFrom(r.city, r.country)?.id;
    if (id) towns[id] = (towns[id] ?? 0) + Number(r.fans);
  }
  return towns;
}
