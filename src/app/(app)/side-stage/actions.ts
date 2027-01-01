"use server";

import { redirect } from "next/navigation";
import { mySender } from "@/lib/mail/store";
import { myAddress } from "@/lib/funnels";
import { builderBase } from "@/app/connections/origin";
import { MAX_WORDS, roomName, tidyWords } from "@/lib/room/room";
import { artistHere, roomUrl } from "@/lib/room/run";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Writes the email that brings fans into the room, as a draft. Nothing is sent from
// here: the artist reads it, changes it and presses Send on the Emails page. Its
// button knows which fan pressed it (markPageLinks in src/lib/site.ts).
export async function emailFans(song: string | null): Promise<{ ok: false; error: string } | void> {
  const artist = await artistHere();
  if (!artist) redirect("/login");
  const [{ sender }, { handle }, base] = await Promise.all([mySender(), myAddress(), builderBase()]);
  const { data: room } = await createAdminClient()!.from("rooms").select("name, open").eq("artist_id", artist).maybeSingle();
  if (!room?.open) return { ok: false, error: "Open your room first." };
  if (!handle) return { ok: false, error: "Set your link name in Settings first." };
  const name = roomName(room.name);
  const title = tidyWords(song, MAX_WORDS.title);
  const end = sender?.from_name ? `\n\n${sender.from_name}` : "";
  const { data, error } = await (await createClient())
    .from("emails")
    .insert({
      subject: title ? `"${title}" is in ${name}` : `Come into ${name}`,
      body: title
        ? `Hi {name},\n\nI just put "${title}" in ${name}. Come and have a listen, and tell me what you think.${end}`
        : `Hi {name},\n\nI've opened a room just for people on this list. It's called ${name}. I'll put songs in there first, and we can talk.\n\nPress the button and you're in. There's no password.${end}`,
      button_label: "Come in",
      button_url: roomUrl(handle, base),
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: "That didn't work. Try again." };
  redirect(`/emails/${data.id}`);
}
