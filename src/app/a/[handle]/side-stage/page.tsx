import type { Metadata } from "next";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { Suspense } from "react";
import { FanNotFound } from "@/fan/NotFound";
import { cityFrom } from "@/lib/room/cities";
import { roomName, type Look } from "@/lib/room/room";
import { cookieFor, look, roomAt, visitorFrom } from "@/lib/room/run";
import { funnelUrl, LINKS_URL } from "@/lib/site";
import { Door } from "@/room/Door";
import { fanLook } from "@/room/look";

// An artist's Side Stage, for their fans (docs/SIDE-STAGE.md): thefrontrow.fans/maya/side-stage.
// Opening this page never uses up a link: mail apps open links to check them, so a
// fan presses "Come in" themself.

export const metadata: Metadata = { title: "Side Stage", robots: { index: false }, referrer: "no-referrer" };

type Props = PageProps<"/a/[handle]/side-stage">;

export default function SideStagePage(props: Props) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0b0b0c]" />}>
      <Open {...props} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (typeof v === "string" && v.length <= 100 ? v : undefined);

async function Open({ params, searchParams }: Props) {
  await io();
  const [{ handle }, q, jar] = await Promise.all([params, searchParams, cookies()]);
  const room = await roomAt(handle.toLowerCase());
  if (!room) return <FanNotFound />;
  const style = fanLook(room.theme);
  const artist = room.artist || "The artist";
  const name = roomName(room.name);
  if (!room.open)
    return (
      <main style={style} className="grid min-h-dvh place-items-center bg-(--r-bg) px-6 text-center text-(--r-text)">
        <div>
          <h1 className="text-2xl font-semibold">The room is shut right now.</h1>
          <p className="mt-2 text-(--r-muted)">{artist} will email you when it opens.</p>
        </div>
      </main>
    );
  const visitor = await visitorFrom(room.artist_id, jar.get(cookieFor(room.artist_id))?.value);
  const first = visitor?.member ? await look({ artist: room.artist_id, member: visitor.member }) : null;
  const [k, m] = [one(q.k), one(q.m)];
  return (
    <main style={style} className="min-h-dvh bg-(--r-bg) text-(--r-text)">
      <title>{`${name} · ${artist}`}</title>
      <Door
        handle={room.handle}
        name={name}
        artist={artist}
        way={k ? { k } : m ? { m } : null}
        join={room.join ? funnelUrl(LINKS_URL ? `${LINKS_URL}/${room.handle}` : `/a/${room.handle}`, room.join) : null}
        said={visitor && !visitor.member ? { name: (visitor.said.name ?? "").split(" ")[0].slice(0, 30), town: cityFrom(visitor.said.city, visitor.said.country)?.id ?? null } : null}
        inside={visitor?.member && first?.ok && first.data ? { first: first.data as Look, me: { name: visitor.name ?? "", town: visitor.town } } : null}
      />
    </main>
  );
}
