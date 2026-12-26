import type { Block } from "../types";
import { cleanWho, meets, whoProblem, type Asked, type Who } from "../surveys/who.ts";
import { whatsWrong, type Mail } from "./render.ts";

// An email sequence: the emails a fan gets one after the other once they join a
// funnel (migration 0015). Pure: the builder, the server and the checks share it.

export type SequenceEmail = {
  id: string;
  wait: number; // days after the email before it. The first one goes straight away
  subject: string;
  body: string;
  button_label: string;
  button_url: string;
  song_title: string;
  song_cover: string;
  song_url: string;
  who: Who | null; // null: everyone. The first one always is
};

export const USUAL_WAIT = 2;
export const LONGEST_WAIT = 365;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const blankEmail = (more: Partial<SequenceEmail> = {}): SequenceEmail => ({
  id: crypto.randomUUID(),
  wait: USUAL_WAIT,
  subject: "",
  body: "Hi {name},\n\n",
  button_label: "",
  button_url: "",
  song_title: "",
  song_cover: "",
  song_url: "",
  who: null,
  ...more,
});

// Only the fields we know, in the sizes the database takes. The words are kept
// as typed, so a half-finished email is never lost; problems() says what's left.
export function cleanEmails(input: unknown): SequenceEmail[] | null {
  if (!Array.isArray(input)) return null;
  const seen = new Set<string>();
  const out: SequenceEmail[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return null;
    const e = raw as Record<string, unknown>;
    const id = typeof e.id === "string" ? e.id.toLowerCase() : "";
    if (!UUID.test(id) || seen.has(id)) return null;
    seen.add(id);
    const text = (key: string, max: number) => (typeof e[key] === "string" ? (e[key] as string).slice(0, max) : "");
    const wait = Math.round(Number(e.wait));
    out.push({
      id,
      wait: out.length === 0 ? 0 : Math.min(LONGEST_WAIT, Math.max(1, Number.isFinite(wait) ? wait || USUAL_WAIT : USUAL_WAIT)),
      subject: text("subject", 150),
      body: text("body", 20000),
      button_label: text("button_label", 40),
      button_url: text("button_url", 2000).trim(),
      song_title: text("song_title", 120),
      song_cover: text("song_cover", 2000).trim(),
      song_url: text("song_url", 2000).trim(),
      who: out.length === 0 ? null : cleanWho(e.who),
    });
  }
  return out;
}

export const asMail = (e: SequenceEmail, giftUrl = ""): Mail => ({
  subject: e.subject,
  body: e.body,
  buttonLabel: e.button_label,
  buttonUrl: e.button_url,
  songTitle: e.song_title,
  songCover: e.song_cover,
  songUrl: e.song_url,
  giftUrl,
});

// A gap from the ready-made outline that hasn't been filled in, like {Your story}.
const GAP = /\{(?!name\})[^{}]+\}/i;

// `surveys` is left out where the artist's surveys aren't at hand.
export function problemWith(e: SequenceEmail, surveys?: Asked[]): string | null {
  const gap = `${e.subject}\n${e.song_title}\n${e.body}`.match(GAP);
  if (gap) return `Fill in the gap: ${gap[0].replace(/\s+/g, " ")}`;
  return whatsWrong(asMail(e)) ?? (surveys ? whoProblem(e.who, surveys) : null);
}

// What's stopping this from going live, one line per email. Empty: it's ready.
export function problems(emails: SequenceEmail[], surveys?: Asked[]): { id: string; number: number; problem: string }[] {
  return emails.flatMap((e, i) => {
    const problem = problemWith(e, surveys);
    return problem ? [{ id: e.id, number: i + 1, problem }] : [];
  });
}

// The latest day each email arrives, counted from joining. The first is day 0. An
// email that isn't for a fan is skipped, wait and all, and a fan gives one answer
// to a question: so of the emails for its answers, only the longest path counts.
export function dayOf(emails: SequenceEmail[]): number[] {
  return emails.map((e, i) => {
    let day = 0;
    const asked = new Map<string, SequenceEmail[]>();
    for (const x of emails.slice(1, i + 1)) {
      if (!x.who) day += x.wait;
      else asked.set(x.who.survey + x.who.q, [...(asked.get(x.who.survey + x.who.q) ?? []), x]);
    }
    for (const list of asked.values()) {
      const answers = [...new Set(list.flatMap((x) => x.who!.any)), null]; // null: no answer
      const gets = (x: SequenceEmail, answer: string | null) => (answer === null ? x.who!.rest : x.who!.any.includes(answer));
      const could = answers.filter((a) => !list.includes(e) || gets(e, a));
      day += Math.max(0, ...could.map((a) => list.reduce((n, x) => (gets(x, a) ? n + x.wait : n), 0)));
    }
    return day;
  });
}

// The same for one kind of fan, such as "said I make music": null where they don't get it. One
// who has answered isn't sent the email that asks (email_fits, migration 0018).
export function daysFor(emails: SequenceEmail[], fan: Who): (number | null)[] {
  let day = 0;
  const asks = (e: SequenceEmail) => fan.any.length > 0 && e.button_url.toLowerCase().includes(`/s/${fan.survey.toLowerCase()}`);
  return emails.map((e, i) => (i === 0 ? 0 : meets(e.who, fan) && !asks(e) ? (day += e.wait) : null));
}

export const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export const removeEmail = (emails: SequenceEmail[], id: string): SequenceEmail[] => cleanEmails(emails.filter((e) => e.id !== id)) ?? emails;

// The new order after dragging one email onto another's place.
export function moveEmail(emails: SequenceEmail[], from: number, to: number): SequenceEmail[] {
  if (from === to || from < 0 || to < 0 || from >= emails.length || to >= emails.length) return emails;
  const next = [...emails];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return cleanEmails(next) ?? emails; // whichever is first now goes straight away
}

export const sameEmails = (a: SequenceEmail[], b: SequenceEmail[]) => JSON.stringify(cleanEmails(a)) === JSON.stringify(cleanEmails(b));

// The download a funnel's forms give, if any: it goes in the first email by itself.
export function giftIn(steps: { blocks: Block[] }[]): string {
  const look = (blocks: Block[]): string => {
    for (const b of blocks) {
      const gift = b.type === "form" && typeof b.props.gift === "string" ? b.props.gift.trim() : "";
      if (/^https?:\/\//i.test(gift)) return gift;
      for (const list of b.children ?? []) {
        const hit = look(list);
        if (hit) return hit;
      }
    }
    return "";
  };
  for (const s of steps) {
    const hit = look(s.blocks);
    if (hit) return hit;
  }
  return "";
}

// The ready-made outline. The words are true for any artist, and what only they
// can say is a gap in curly brackets, which has to be filled in before it can go out.
export function outline(artist: string, song: string, gift = false): SequenceEmail[] {
  const by = artist.trim() || "{Your name}";
  const first = song.trim() || "{Your first song}";
  const download = gift ? "Your download is below. " : "";
  return [
    blankEmail({
      wait: 0,
      subject: "You're in. Here's what's coming",
      body: `Hi {name},\n\nGood to have you here. ${download}Over the next two weeks I'll send you a few songs, and what's behind each one.\n\nThe first one arrives in two days: ${first}.\n\n${by}`,
    }),
    blankEmail({
      wait: 2,
      subject: `The story behind ${first}`,
      body: `Hi {name},\n\nThis is the story behind ${first}.\n\n{What was going on when you wrote it?}\n\n{Which line or moment means the most to you, and why?}\n\nHave a listen with that in mind.\n\n${by}`,
      song_title: first,
    }),
    blankEmail({
      wait: 2,
      subject: "Why I make music",
      body: `Hi {name},\n\nI want to tell you a bit about me.\n\n{Where are you from, and how did music start for you?}\n\n{What keeps you making it?}\n\n${by}`,
    }),
    blankEmail({
      wait: 3,
      subject: "{Your second song}, and where it came from",
      body: `Hi {name},\n\nHere's another one for you: {Your second song}.\n\n{Tell its story. Rough is fine, the way you'd tell a friend}\n\n${by}`,
      song_title: "{Your second song}",
    }),
    blankEmail({
      wait: 3,
      subject: "One more song, and a question",
      body: `Hi {name},\n\nThis one is {Your third song}.\n\n{Tell its story}\n\nNow I'd like to hear from you. {Ask one question that's easy to answer}\n\nJust reply to this email. It comes to me.\n\n${by}`,
      song_title: "{Your third song}",
    }),
    blankEmail({
      wait: 4,
      subject: "Thank you",
      body: `Hi {name},\n\nThank you for listening, and for reading these.\n\nIf you'd like to support the music, my merch is below. {Say what you're proud of in the store}\n\nYou'll hear from me when there's something new.\n\n${by}`,
      button_label: "See the merch",
      button_url: "",
    }),
  ];
}
