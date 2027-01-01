import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { after } from "next/server";
import { canSend, mailBase, mailLog, sendDirect, sendsFrom } from "@/lib/mail/run";
import { renderMail, safeName } from "@/lib/mail/render";
import { APP_URL, LINKS_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isId } from "@/lib/surveys/survey";
import type { Theme } from "@/lib/types";
import { NO, ROOM_SLUG, roomName, type Look, type Person, type Post } from "./room";

// Side Stage's server side (docs/SIDE-STAGE.md). Everything in the room is read and
// written here with the server's own key, so this file is where "who's asking" is
// decided: the artist from their sign-in, a fan from the cookie their emailed link
// gave them. Neither ever comes from what the browser says.

export type Room = { artist_id: string; handle: string; name: string; welcome: string; open: boolean; artist: string | null; theme: Partial<Theme> | null; join: string | null };
export type Who = { artist: string; member: string | null }; // null: the artist themself
export type Visitor = { fan: string; member: string | null; name: string | null; town: string | null; said: { name: string | null; city: string | null; country: string | null } };
export type Out<T> = { ok: true; data: T } | { ok: false; error: string; status: number };

const db = () => {
  const admin = createAdminClient();
  if (!admin) throw new Error("room: no key");
  return admin;
};
export const scramble = (v: string) => createHash("sha256").update(`room:${v}`).digest("hex");
const code = () => randomBytes(32).toString("base64url");
const isCode = (v: unknown): v is string => typeof v === "string" && /^[\w-]{43}$/.test(v);

export function roomLog(event: string, more: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ scope: "room", event, ...more })); // never names, addresses or words
}

// A call to the database, with its "no" in plain words.
export async function ask<T>(fn: string, args: Record<string, unknown>): Promise<Out<T>> {
  const { data, error } = await db().rpc(fn, args);
  if (!error) return { ok: true, data: data as T };
  const known = Object.entries(NO).find(([k]) => error.message === k)?.[1];
  if (!known) roomLog("failed", { fn, code: error.code });
  return { ok: false, ...(known ?? { error: "That didn't work. Try again.", status: 500 }) };
}

// The full address of an artist's room. Always the shared one (or the builder's),
// even for an artist with a web address of their own: the cookie lives there.
export const roomUrl = (handle: string, base = mailBase()) => `${LINKS_URL || `${APP_URL || base}/a`}/${handle}/${ROOM_SLUG}`;

export async function roomAt(handle: string): Promise<Room | null> {
  if (!/^[a-z0-9-]{2,40}$/.test(handle)) return null;
  const { data, error } = await db().rpc("room_at", { p_handle: handle });
  if (error) throw new Error(`room: ${error.code}`);
  return data as Room | null;
}

// ---------- fans ------------------------------------------------------------------------

// One cookie per artist's room, so being in one never says anything to another.
export const cookieFor = (artist: string) => `ss-${artist.slice(0, 8)}`;
export const SESSION_DAYS = 180;

export async function visitorFrom(artist: string, cookie: string | undefined): Promise<Visitor | null> {
  if (!isCode(cookie)) return null;
  const { data, error } = await db().rpc("room_who", { p_artist: artist, p_session: scramble(cookie) });
  if (error) throw new Error(`room who: ${error.code}`);
  return data as Visitor | null;
}

// Emails a fan their way in. Takes the same time and says the same thing whether or
// not that address is on the list, so nobody can find out who is.
export function sendLink(room: Room, by: { email: string } | { used: string }, request: Request) {
  const token = code();
  after(async () => {
    const { data, error } = await db().rpc("room_ask", { p_artist: room.artist_id, p_email: "email" in by ? by.email : null, p_used: "used" in by ? scramble(by.used) : null, p_hash: scramble(token) });
    if (error) return roomLog("ask_failed", { code: error.code });
    const to = data as { email: string; name: string | null; token: string } | null;
    const from = sendsFrom();
    if (!to || !from) return;
    const base = mailBase(request);
    const artist = room.artist || "The artist";
    const unsubscribeUrl = `${base}/u/${to.token}`;
    const mail = renderMail(
      {
        subject: `Your way into ${artist}'s ${roomName(room.name)}`,
        body: `Hi {name},\n\nPress the button and you're in. It works once, for the next hour.\n\nDidn't ask for this? You can ignore it.`,
        buttonLabel: "Come in",
        buttonUrl: `${roomUrl(room.handle, base)}?k=${token}`,
      },
      { fromName: artist, replyTo: from },
      { name: safeName(to.name), unsubscribeUrl },
    );
    await sendDirect({ ...mail, id: randomUUID(), to: to.email, fromName: artist, replyTo: from, unsubscribeUrl: `${base}/api/email/unsubscribe/${to.token}` });
    mailLog("room_link_sent");
  });
}

// key: from the emailed link (k) or a button in one of the artist's emails (m).
export async function enter(room: Room, key: { k?: unknown; m?: unknown }): Promise<{ in: string } | "used" | "no"> {
  const message = isId(key.m) ? (key.m as string) : null;
  if (!message && !isCode(key.k)) return "no";
  const session = code();
  const { data, error } = await db().rpc("room_enter", { p_artist: room.artist_id, p_hash: scramble(message ?? (key.k as string)), p_message: message, p_session: scramble(session) });
  if (error) throw new Error(`room enter: ${error.code}`);
  return data === "in" ? { in: session } : (data as "used" | "no");
}

export const canEmailLinks = () => canSend();

// ---------- what's in it --------------------------------------------------------------------

export const look = (w: Who, version = 0) => ask<Look | null>("room_look", { p_artist: w.artist, p_member: w.member, p_version: version });
export const earlier = (w: Who, place: string, before: string) => ask<Post[]>("room_earlier", { p_artist: w.artist, p_member: w.member, p_place: place, p_before: before });

// ---------- the artist ------------------------------------------------------------------------

// The signed-in artist, or null.
export async function artistHere(): Promise<string | null> {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  return user?.id ?? null;
}

export async function people(artist: string): Promise<Person[]> {
  const out = await ask<Person[]>("room_people", { p_artist: artist });
  if (!out.ok) throw new Error("room people");
  return out.data;
}

// ---------- songs -----------------------------------------------------------------------------

const SONGS = "room-songs";
const KINDS: Record<string, { ext: string; type: string }> = {
  "audio/mpeg": { ext: "mp3", type: "audio/mpeg" },
  "audio/mp3": { ext: "mp3", type: "audio/mpeg" },
  "audio/mp4": { ext: "m4a", type: "audio/mp4" },
  "audio/x-m4a": { ext: "m4a", type: "audio/mp4" },
  "audio/m4a": { ext: "m4a", type: "audio/mp4" },
};

// Songs go straight from the artist's browser to storage: too big to pass through
// the web server. The address is made here, in their own folder, and works once.
export async function songSlot(artist: string, type: string): Promise<{ path: string; url: string; type: string } | null> {
  const kind = KINDS[type];
  if (!kind) return null;
  const path = `${artist}/${randomUUID()}.${kind.ext}`;
  const { data, error } = await db().storage.from(SONGS).createSignedUploadUrl(path);
  if (error) {
    roomLog("song_slot_failed", { problem: error.name });
    return null;
  }
  return { path, url: data.signedUrl, type: kind.type };
}

// Is it there, theirs, and really music? Anything else is thrown away.
export async function songArrived(artist: string, path: string): Promise<boolean> {
  if (!new RegExp(`^${artist}/[0-9a-f-]{36}\\.(mp3|m4a)$`).test(path)) return false;
  const files = db().storage.from(SONGS);
  const { data } = await files.createSignedUrl(path, 60);
  if (!data) return false;
  const start = await fetch(data.signedUrl, { headers: { range: "bytes=0-11" }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!start?.ok || !start.body) return false;
  const first = (await start.body.getReader().read()).value ?? new Uint8Array();
  const text = (a: number, b: number) => String.fromCharCode(...first.slice(a, b));
  const music = path.endsWith(".mp3") ? text(0, 3) === "ID3" || (first[0] === 0xff && (first[1] & 0xe0) === 0xe0) : text(4, 8) === "ftyp";
  if (!music) await dropSong(path);
  return music;
}

export async function dropSong(path: string) {
  const { error } = await db().storage.from(SONGS).remove([path]);
  if (error) roomLog("song_not_deleted", { problem: error.name });
}

// A private address for one song, for somebody who's in the room. It stops working
// after a few hours, so a copied one isn't much use.
export async function songUrl(w: Who, post: string, download: boolean): Promise<string | null> {
  const found = await ask<{ song_path: string | null; song_title: string | null; song_keep: boolean }>("room_post", { p_artist: w.artist, p_member: w.member, p_post: post });
  if (!found.ok || !found.data.song_path || (download && w.member && !found.data.song_keep)) return null;
  const { song_path: path, song_title: title } = found.data;
  const name = `${(title ?? "song").replace(/[\\/:*?"<>|\r\n]/g, " ").trim() || "song"}${path.slice(path.lastIndexOf("."))}`;
  const { data } = await db().storage.from(SONGS).createSignedUrl(path, 4 * 3600, download ? { download: name } : undefined);
  return data?.signedUrl ?? null;
}
