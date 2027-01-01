"use client";

import { Check, Link2, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useCopy } from "@/components/useCopy";
import { Button } from "@/components/ui/button";
import type { Look } from "@/lib/room/room";
import { dropSong } from "@/room/dropSong";
import { Room } from "@/room/Room";
import type { Lights } from "@/room/WorldMap";
import { emailFans } from "./actions";
import { Composer } from "./Composer";

export function ArtistRoom({ first, artist, list, link }: { first: Look; artist: string; list: Lights; link: string }) {
  const router = useRouter();
  const [copied, copy] = useCopy();
  const [posted, setPosted] = useState<{ song: string | null } | null>(null);
  const [pending, start] = useTransition();
  const tell = (song: string | null) =>
    start(async () => {
      const a = await emailFans(song);
      if (a && !a.ok) toast.error(a.error);
    });
  return (
    <Room
      place={PLACE}
      first={first}
      artist={artist}
      me={null}
      list={list}
      pickSong={dropSong}
      onOut={() => router.refresh()}
      side={
        <>
          <Button variant="outline" onClick={() => void copy(link)}>
            {copied ? <Check aria-hidden /> : <Link2 aria-hidden />} {copied ? "Copied" : "Copy the link"}
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => tell(null)}>
            <Mail aria-hidden /> Invite your fans
          </Button>
        </>
      }
      composer={(refresh) => (
        <>
          <Composer refresh={refresh} onPosted={setPosted} />
          {posted && (
            <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-5 py-3.5 text-sm">
              <span>{posted.song ? `"${posted.song}" is on your stage.` : "That's on your stage."}</span>
              <Button size="sm" variant="outline" className="ml-auto" disabled={pending} onClick={() => tell(posted.song)}>
                <Mail aria-hidden /> Tell your fans by email
              </Button>
            </div>
          )}
        </>
      )}
    />
  );
}
const PLACE = { as: "artist" } as const;
