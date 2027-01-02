// Side Stage's rules: names, words and what a page is sent (docs/SIDE-STAGE.md).
// Pure, so the page and the server agree.

// What the room is called until an artist gives theirs a name.
export const ROOM_NAME = "Side Stage";
// Where it is, after the artist's link name: thefrontrow.fans/maya/side-stage
export const ROOM_SLUG = "side-stage";
export const roomName = (name: string | null | undefined) => (name ?? "").trim() || ROOM_NAME;

export const MAX_WORDS = { stage: 2000, chat: 500, reply: 500, welcome: 280, name: 30, option: 60, title: 80 };
export const MAX_SONG = 30 * 1024 * 1024;

export type Song = { title: string; seconds?: number; wave?: string; keep: boolean };
export type Post = {
  id: string;
  at: string;
  body: string;
  by?: { id: string; name: string; town?: string }; // missing: the artist
  mine: boolean;
  song?: Song;
  picture?: string;
  pinned?: true;
  hearts: number;
  hearted: boolean;
  loved?: true; // the artist gave it a heart
  poll?: { text: string; votes: number }[];
  voted?: number;
  reports?: number; // the artist only
  replies?: Post[];
};
export type Now = { version: number; artistHere: boolean; here: number; hereIn: string[] };
export type Look = Now & {
  room: { name: string; welcome: string; open: boolean; fansTalk: boolean };
  people: number;
  towns: Record<string, number>;
  stage: Post[];
  chat: Post[];
};
export type Person = { id: string; name: string; town: string | null; email: string; joined: string; seen: string; removed: boolean; left: boolean; wrote: number };

// Line breaks kept, but not a screen full of them, and none of the characters that
// flip or hide text.
export const tidyWords = (v: unknown, max: number) =>
  (typeof v === "string" ? v : "")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max)
    .trim();

const flat = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/[1|!]/g, "l")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/i/g, "l");

// Why a name can't be used, or null. Nobody gets to look like the artist.
export function nameProblem(name: string, artist: string): string | null {
  if (!name) return "Type the name you want people to see.";
  if (name.length > MAX_WORDS.name) return "Use 30 letters or fewer.";
  if (/@|https?:|www\.|\.(com|net|org|au|io|fans)\b/i.test(name)) return "Use a name, not an email or a link.";
  if (!/[\p{L}\p{N}]/u.test(name)) return "Use at least one letter or number.";
  const n = flat(name);
  const a = flat(artist);
  if ((a && (n === a || (a.length >= 4 && n.startsWith(a)) || n === `the${a}`)) || /^(the)?(offlclal|artlst|admln|moderator|thefrontrow)/.test(n)) return "That name belongs to the artist. Pick another.";
  return null;
}

// "2 min", "3 h", "Tue", "14 Dec". `now` comes in so it can be tested.
export function ago(at: string, now: number): string {
  const d = new Date(at);
  const mins = Math.floor((now - d.getTime()) / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins} min`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)} h`;
  if (mins < 60 * 24 * 6) return d.toLocaleDateString("en-AU", { weekday: "short" });
  return d.toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(new Date(now).getFullYear() === d.getFullYear() ? {} : { year: "numeric" }) });
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-AU")} ${n === 1 ? one : many}`;

// "midnight_final-MASTER 2.mp3" is a start: the artist can change it.
export const titleFrom = (file: string) => file.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_WORDS.title);

// Splits words into plain text and links. Only the artist's are ever pressable: a
// link from somebody else could go anywhere.
export function withLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let from = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+[^\s<>"'.,!?;:)\]]/g)) {
    if (m.index > from) out.push({ text: text.slice(from, m.index) });
    out.push({ text: m[0].replace(/^https?:\/\/(www\.)?/, ""), href: m[0] });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}

// What the database says no with (migration 0025), in plain words.
export const NO: Record<string, { error: string; status: number }> = {
  "not in": { error: "You're not in the room any more. Use the link in your email to come back in.", status: 401 },
  gone: { error: "That's been taken down.", status: 404 },
  quiet: { error: "Only the artist can write right now.", status: 403 },
  slow: { error: "That's a lot at once. Give it half a minute.", status: 429 },
  twice: { error: "You just said that.", status: 409 },
};
