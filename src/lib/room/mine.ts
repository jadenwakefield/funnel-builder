import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { joined } from "@/lib/artist-os/joined";
import { listMyFans } from "@/lib/fans";
import { mySender } from "@/lib/mail/store";
import { createAdminClient } from "@/lib/supabase/admin";
import { placesOf } from "@/lib/where";
import { artistHere } from "./run";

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

// Where everyone on their list is.
export const listPlaces = async () => placesOf(await listMyFans());
