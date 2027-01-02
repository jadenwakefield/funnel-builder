import { cookies } from "next/headers";
import { EMAIL } from "@/lib/consent";
import { cityById } from "@/lib/room/cities";
import { MAX_SONG, MAX_WORDS, nameProblem, NO, tidyWords } from "@/lib/room/room";
import { ask, canEmailLinks, cookieFor, dropSong, earlier, enter, look, people, sendLink, SESSION_DAYS, songArrived, songSlot, type Out, type Room, type Visitor, type Who } from "@/lib/room/run";
import { fromHere, whoAsks } from "@/lib/room/visit";
import { isId } from "@/lib/surveys/survey";

// Everything a page does in Side Stage (docs/SIDE-STAGE.md): {do: "say", …}. Who's
// asking is worked out first, from a sign-in or a cookie (src/lib/room/visit.ts).
// The database then checks again that what they touch is in their own room.

type Body = Record<string, unknown>;
const no = (error: string, status = 400) => Response.json({ error }, { status });
const send = (out: Out<unknown>) => (out.ok ? Response.json(out.data ?? { ok: true }) : no(out.error, out.status));
const OUT = NO["not in"];

export async function POST(request: Request) {
  if (!fromHere(request)) return no("Open the room's own page and try again.", 403);
  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body || typeof body !== "object" || typeof body.do !== "string") return no("That didn't come through. Try again.");
  const from = await whoAsks(body);
  if (!from) return no(body.as === "artist" ? "Your sign-in ran out. Refresh the page." : "This room isn't here.", body.as === "artist" ? 401 : 404);

  if (from.kind === "fan") {
    if (!from.room.open) return no("The room is shut right now.", 403);
    const done = await door(body, from.room, from.visitor, request);
    if (done) return done;
    if (!from.who) return no(OUT.error, OUT.status);
  }
  return (await inside(body, from.who!)) ?? (from.kind === "fan" ? await fanOnly(body, from.who!, from.room) : await artistOnly(body, from.who.artist)) ?? no("That didn't come through. Try again.");
}

// Getting in, before anyone knows who they are.
async function door(body: Body, room: Room, visitor: Visitor | null, request: Request): Promise<Response | null> {
  switch (body.do) {
    case "link": {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : "";
      if (!EMAIL.test(email)) return no("Enter a real email address.");
      if (!canEmailLinks()) return no("Emails aren't working right now. Try again soon.", 503);
      sendLink(room, { email }, request);
      return Response.json({ ok: true });
    }
    case "again": {
      const used = typeof body.key === "string" ? body.key.slice(0, 100) : "";
      if (!used || !canEmailLinks()) return no("That didn't work. Type your email instead.");
      sendLink(room, { used }, request);
      return Response.json({ ok: true });
    }
    case "enter": {
      const way = await enter(room, { k: body.k, m: body.m });
      if (typeof way === "string") return Response.json({ way }, { status: way === "used" ? 409 : 403 });
      (await cookies()).set(cookieFor(room.artist_id), way.in, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_DAYS * 86_400 });
      return Response.json({ ok: true });
    }
    case "join": {
      if (!visitor) return no(OUT.error, OUT.status);
      if (!visitor.member && body.age !== true) return no("Tick the box to say you're 16 or over.");
      const name = tidyWords(body.name, 60).replace(/\s+/g, " ");
      const wrong = nameProblem(name, room.artist ?? "");
      if (wrong) return no(wrong);
      const town = body.town ? cityById(String(body.town))?.id : null;
      if (town === undefined) return no("Pick your town from the list, or leave it out.");
      const out = await ask<string>("room_join", { p_artist: room.artist_id, p_fan: visitor.fan, p_name: name, p_town: town });
      return out.ok ? Response.json({ ok: true }) : no(out.error, out.status);
    }
    case "bye": {
      (await cookies()).delete(cookieFor(room.artist_id));
      return Response.json({ ok: true });
    }
  }
  return null;
}

// What anyone in the room can do.
async function inside(body: Body, who: Who): Promise<Response | null> {
  const args = { p_artist: who.artist, p_member: who.member };
  switch (body.do) {
    case "look":
      return send(await look(who, Number.isSafeInteger(body.version) ? (body.version as number) : 0));
    case "earlier": {
      const before = typeof body.before === "string" && !Number.isNaN(Date.parse(body.before)) ? body.before : null;
      return before ? send(await earlier(who, body.place === "stage" ? "stage" : "chat", before)) : null;
    }
    case "say":
      return say(body, who);
    case "heart":
      return isId(body.post) ? send(await ask("room_heart", { ...args, p_post: body.post, p_on: body.on === true })) : null;
    case "remove": {
      if (!isId(body.post)) return null;
      const out = await ask<string | null>("room_remove", { ...args, p_post: body.post });
      if (out.ok && out.data) await dropSong(out.data);
      return out.ok ? Response.json({ ok: true }) : no(out.error, out.status);
    }
  }
  return null;
}

async function say(body: Body, who: Who): Promise<Response> {
  const artist = !who.member;
  const parent = isId(body.parent) ? body.parent : null;
  const place = body.place === "stage" ? "stage" : "chat";
  const words = tidyWords(body.body, artist ? MAX_WORDS.stage : parent ? MAX_WORDS.reply : MAX_WORDS.chat);
  const extra: Body = {};
  if (artist && !parent) {
    const song = body.song as { path?: unknown; title?: unknown; seconds?: unknown; wave?: unknown; keep?: unknown } | undefined;
    if (song) {
      const title = tidyWords(song.title, MAX_WORDS.title).replace(/\s+/g, " ");
      if (!title) return no("Give your song a name.");
      if (typeof song.path !== "string" || !(await songArrived(who.artist, song.path))) return no("That song didn't come through. Use an MP3 or M4A and try again.");
      const seconds = Math.round(Number(song.seconds));
      extra.song = { path: song.path, title, seconds: seconds >= 1 && seconds <= 7200 ? seconds : null, wave: typeof song.wave === "string" && /^[0-9a-z]{64}$/.test(song.wave) ? song.wave : null, keep: song.keep === true };
    }
    if (body.picture) {
      const ours = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/${who.artist}/`;
      if (typeof body.picture !== "string" || !body.picture.startsWith(ours) || !/^[\w-]+\.\w{3,4}$/.test(body.picture.slice(ours.length))) return no("That picture didn't come through. Add it again.");
      extra.picture = body.picture;
    }
    if (Array.isArray(body.poll)) {
      const options = body.poll.slice(0, 4).map((o) => tidyWords(o, MAX_WORDS.option).replace(/\s+/g, " ")).filter(Boolean);
      if (options.length < 2) return no("Give your poll at least two choices.");
      if (!words) return no("Write the question for your poll.");
      extra.poll = options;
    }
  }
  if (!words && !Object.keys(extra).length) return no("Write something first.");
  const out = await ask<string>("room_say", { p_artist: who.artist, p_member: who.member, p: { place, parent, body: words, ...extra } });
  return out.ok ? Response.json({ id: out.data }) : no(out.error, out.status);
}

async function fanOnly(body: Body, who: Who, room: Room): Promise<Response | null> {
  const args = { p_artist: who.artist, p_member: who.member };
  switch (body.do) {
    case "vote":
      return isId(body.post) && Number.isInteger(body.choice) ? send(await ask("room_vote", { ...args, p_post: body.post, p_choice: body.choice })) : null;
    case "report":
      return isId(body.post) ? send(await ask("room_report", { ...args, p_post: body.post })) : null;
    case "leave": {
      const out = await ask("room_leave", args);
      if (out.ok) (await cookies()).delete(cookieFor(room.artist_id));
      return send(out);
    }
  }
  return null;
}

async function artistOnly(body: Body, artist: string): Promise<Response | null> {
  switch (body.do) {
    case "slot": {
      if (typeof body.size !== "number" || body.size > MAX_SONG) return no("That song is over 30 MB. Save it as an MP3 and try again.");
      const slot = await songSlot(artist, String(body.type));
      return slot ? Response.json(slot) : no("Songs can be MP3 or M4A.");
    }
    case "pin":
      return isId(body.post) ? send(await ask("room_pin", { p_artist: artist, p_post: body.post, p_on: body.on === true })) : null;
    case "settle":
      return isId(body.post) ? send(await ask("room_settle", { p_artist: artist, p_post: body.post })) : null;
    case "putOut":
      return isId(body.who) ? send(await ask("room_put_out", { p_artist: artist, p_who: body.who, p_out: body.out === true })) : null;
    case "people":
      return Response.json(await people(artist));
    case "save":
      return send(await ask("room_save", { p_artist: artist, p_name: tidyWords(body.name, MAX_WORDS.name).replace(/\s+/g, " "), p_welcome: tidyWords(body.welcome, MAX_WORDS.welcome), p_open: body.open === true, p_fans_talk: body.fansTalk !== false }));
  }
  return null;
}
