// Which words of a new funnel the AI may rewrite, and whether what it wrote can
// be used (docs/FAN-PATHS.md). Pure, so Node's test runner covers it. Anything
// that fails here keeps our usual words. It never sees or changes links, prices,
// survey answers or settings.

import type { Kit } from "@/editor/extras";
import type { Block, BlockType } from "@/lib/types";

export type Slot = { id: string; what: string; text: string; max: number };

const FIELDS: Partial<Record<BlockType, [key: string, what: string, max: number][]>> = {
  hero: [["eyebrow", "small line above the page's title", 60]],
  heading: [["text", "heading on the page", 120]],
  text: [["text", "words on the page", 1500]],
  form: [["heading", "heading on the sign-up form", 80], ["intro", "line under that heading", 200]],
  inbox: [["message", "line shown after they join", 200]],
  pass: [["note", "line on the fan's backstage pass", 160], ["joinText", "what people who haven't joined see", 160]],
};

type Visit = (slot: Slot) => string;

// Every slot, in the order a fan meets them. Gives back the kit with each
// slot's words replaced by what `visit` returns.
function walk(kit: Kit, visit: Visit): Kit {
  // The price, filled in or not, stays exactly as it is.
  const prices = ["Your starting price", kit.extras.survey?.price?.trim()];
  const at = (id: string, what: string, text: unknown, max: number) => (typeof text === "string" && text.trim() && !prices.includes(text.trim()) ? visit({ id, what, text, max }) : text);
  const block = (page: string, b: Block): Block => {
    const props = { ...b.props };
    for (const [key, what, max] of FIELDS[b.type] ?? []) if (key in props) props[key] = at(`${b.id}.${key}`, `${what}, on the "${page}" page`, props[key], max);
    return { ...b, props, ...(b.children && { children: b.children.map((list) => list.map((c) => block(page, c))) }) };
  };
  const { survey, party, emails } = kit.extras;
  return {
    funnel: { ...kit.funnel, steps: kit.funnel.steps.map((s) => ({ ...s, blocks: s.blocks.map((b) => block(s.name, b)) })) },
    extras: {
      ...(survey && {
        survey: {
          ...survey,
          title: at("survey.title", survey.purpose === "application" ? "name of what fans apply for" : "name of a short survey", survey.title, 100) as string,
          intro: at("survey.intro", "line under that name", survey.intro, 400) as string,
          thanks: at("survey.thanks", "what they read once they've answered", survey.thanks, 300) as string,
        },
      }),
      ...(party && { party: { ...party, about: at("party.about", "what happens at the listening party", party.about, 500) as string } }),
      ...(emails && {
        emails: emails.map((e, i) => ({
          ...e,
          subject: at(`${e.id}.subject`, `subject of email ${i + 1}`, e.subject, 100) as string,
          body: at(`${e.id}.body`, `email ${i + 1}${e.who ? `, only for fans who said ${e.who.any.join(" or ")}` : ""}`, e.body, 2500) as string,
        })),
      }),
    },
  };
}

export function slots(kit: Kit): Slot[] {
  const out: Slot[] = [];
  walk(kit, (s) => {
    out.push(s);
    return s.text;
  });
  return out;
}

const all = (text: string, look: RegExp): string[] => text.match(look) ?? [];
const GAPS = /\{[^{}]*\}/g;
const LINKS = /(?:https?:\/\/|www\.)[^\s)\]]+|\b[\w.+-]+@[\w-]+\.\w+/gi;
const NUMBERS = /\d+(?:[.,:]\d+)*/g;

// The new words if they're safe to use, or null. `facts`: everything the artist
// told us. A number, link or gap that came from nowhere is made up.
export function usable(slot: Slot, given: unknown, facts: string): string | null {
  if (typeof given !== "string") return null;
  const text = given.replace(/\r\n?/g, "\n").replace(/\s*[—–]\s*/g, ", ").trim();
  if (!text || text.length > slot.max) return null;
  if (slot.max <= 200 && text.includes("\n")) return null;
  const had = all(slot.text, GAPS);
  if (all(text, GAPS).some((g) => !had.includes(g))) return null;
  if (/[{}]/.test(text.replace(GAPS, ""))) return null;
  if (had.includes("{name}") && !text.includes("{name}")) return null;
  const known = `${slot.text}\n${facts}`;
  const links = all(slot.text, LINKS);
  if (links.some((l) => !text.includes(l)) || all(text, LINKS).some((l) => !links.includes(l))) return null;
  const numbers = all(known, NUMBERS);
  if (all(text, NUMBERS).some((v) => !numbers.includes(v))) return null;
  return text;
}

// Puts the new words in. `answered`: how many slots got words that can be used.
// `changed`: how many of those are different from ours. None is fine: an artist
// who told us little may be best served by our words.
export function rewrite(kit: Kit, words: Map<string, unknown>, facts: string): { kit: Kit; answered: number; changed: number } {
  let answered = 0;
  let changed = 0;
  const next = walk(kit, (s) => {
    const text = usable(s, words.get(s.id), facts);
    if (text === null) return s.text;
    answered++;
    if (text !== s.text) changed++;
    return text;
  });
  return { kit: next, answered, changed };
}

// Two or three requests of a similar size, so they can run side by side.
export function batches(list: Slot[]): Slot[][] {
  const emails = list.filter((s) => /\.(subject|body)$/.test(s.id) && s.what.includes("email"));
  const pages = list.filter((s) => !emails.includes(s));
  const half = Math.ceil(emails.length / 4) * 2; // a subject and its email stay together
  return [pages, emails.slice(0, half), emails.slice(half)].filter((b) => b.length);
}
