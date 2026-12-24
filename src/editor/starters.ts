// Ready-made funnels to start from. Each is built once with gaps in it
// ("{artist}", "{title}"), then the artist's own words fill every gap at once.
// A gap left empty gets example words, which the publish check then points out.
//
// Rules for the words in here: nothing that might not be true for the artist
// (no made-up deadlines, prices, reviews or promises), and nothing a fan
// shouldn't see if the artist forgets to change it.

import type { Block, BlockStyle, BlockType, Funnel, Props, Step, Theme, Unlock } from "@/lib/types";
import { addressProblem } from "../lib/site.ts";
import { slugify } from "../lib/slug.ts";
import { newId, newStepId } from "../lib/tree.ts";
import { DEFAULT_THEME } from "./theme.ts";

export type StarterKind = "video" | "song" | "soon" | "tour" | "links" | "merch" | "list" | "blank";
export type StarterDetails = { artist?: string; title?: string; link?: string; date?: string; photo?: string };
type Asks = { title?: { label: string; placeholder: string }; link?: { label: string; placeholder: string }; date?: { label: string } };

export type Starter = { kind: StarterKind; name: string; about: string; good: string; asks: Asks };

export const STARTERS: Starter[] = [
  {
    kind: "video",
    name: "Music video",
    about: "Fans watch, unlock a fan pack, then join your list.",
    good: "Turning views into fans you can reach",
    asks: { title: { label: "Song title", placeholder: "No Destination" }, link: { label: "Video link", placeholder: "https://youtube.com/watch?v=..." } },
  },
  {
    kind: "song",
    name: "New song",
    about: "Fans listen for 30 seconds to unlock a free download.",
    good: "Release week",
    asks: { title: { label: "Song title", placeholder: "No Destination" }, link: { label: "Song link", placeholder: "https://open.spotify.com/track/..." } },
  },
  {
    kind: "soon",
    name: "Coming soon",
    about: "A countdown to release day, and a list to tell on the day.",
    good: "The weeks before a release",
    asks: { title: { label: "Song or album title", placeholder: "No Destination" }, date: { label: "Release date and time" } },
  },
  {
    kind: "links",
    name: "All your links",
    about: "One page for your bio: music, socials, shop and your list.",
    good: "Your Instagram and TikTok bio",
    asks: { link: { label: "Your first link", placeholder: "https://open.spotify.com/artist/..." } },
  },
  {
    kind: "tour",
    name: "Tour dates",
    about: "Every show with tickets, and a city sign-up for the rest.",
    good: "Selling tickets, and finding out where to play next",
    asks: { title: { label: "Tour name", placeholder: "The No Destination Tour" } },
  },
  {
    kind: "merch",
    name: "Merch drop",
    about: "One product, the questions people ask, and a buy button that stays in reach.",
    good: "A new shirt, vinyl or bundle",
    asks: { title: { label: "What are you selling?", placeholder: "No Destination tee" }, link: { label: "Shop link", placeholder: "https://..." } },
  },
  {
    kind: "list",
    name: "Join the list",
    about: "One free thing for an email. The shortest path to a new fan.",
    good: "Ads, and shows where you say it from the stage",
    asks: { title: { label: "What do they get?", placeholder: "The acoustic version" } },
  },
  { kind: "blank", name: "Blank page", about: "Start from nothing and add your own blocks.", good: "When you know exactly what you want", asks: {} },
];

type NewBlock = (type: BlockType) => Block;

export function buildStarter(kind: StarterKind, newBlock: NewBlock): Funnel {
  const make = (type: BlockType, props: Props = {}, style: Partial<BlockStyle> = {}, unlock?: Unlock): Block => {
    const b = newBlock(type);
    return { ...b, props: { ...b.props, ...props }, style: { ...b.style, ...style }, ...(unlock ? { unlock } : {}) };
  };
  const step = (name: string, slug: string, blocks: Block[], id = newStepId()): Step => ({ id, name, slug, type: "page", blocks });
  const hero = (eyebrow: string, title = "{title}", more: Props = {}) => make("hero", { image: "{photo}", artist: "{artist}", eyebrow, title, ...more });
  const thanksId = newStepId();
  // Every sign-up form: says who the emails are from, then goes to the thank-you page.
  const joinForm = (props: Props, style: Partial<BlockStyle> = {}) =>
    make(
      "form",
      { display: "inline", consentText: "By joining, you agree to get emails from {from}. You can unsubscribe any time.", after: "step", afterStep: thanksId, ...props },
      style,
    );
  const thanks = (message: string) => step("You're in", "thanks", [make("inbox", { message }), make("button", { label: "Send it to a friend", action: "share" })], thanksId);
  const intro = (text: string) => make("text", { text }, { align: "center", textColour: "muted", width: "narrow" });
  const after30s = (mediaId: string): Unlock => ({ when: [{ kind: "listened", blockId: mediaId, seconds: 30 }], whileLocked: "show_locked", lockedLabel: "" });

  const steps = ((): Step[] => {
    switch (kind) {
      case "video": {
        const video = make("video", { url: "{link}", title: "{title}" });
        const form = joinForm({ display: "card", heading: "Where should we send it?", askName: true, buttonLabel: "Send it to me" });
        return [
          step("Watch", "watch", [
            hero("Watch the official music video"),
            video,
            make("reward", { label: "Get the fan pack", action: "form", form: form.id }, {}, after30s(video.id)),
            form,
          ]),
          thanks("Your fan pack is on its way."),
        ];
      }
      case "song": {
        const song = make("music", { embed: "{link}", title: "{title}" });
        const form = joinForm({ display: "card", heading: "Where should we send it?", askName: true, buttonLabel: "Send it to me" });
        return [
          step("Listen", "listen", [
            hero("Out now", "{title}", { height: "short" }),
            intro("Press play. After 30 seconds, the free download unlocks."),
            song,
            make(
              "reward",
              {
                lockedText: "Listen for 30 seconds to unlock the free download",
                teaserTitle: "Free download",
                title: "Unlocked!",
                subtitle: "It's yours to keep",
                items: "{title}, full quality",
                label: "Get the free download",
                action: "form",
                form: form.id,
              },
              {},
              after30s(song.id),
            ),
            form,
          ]),
          thanks("Your download is on its way."),
        ];
      }
      case "soon":
        return [
          step("Coming soon", "soon", [
            hero("Coming soon"),
            make("countdown", { mode: "fixed", date: "{date}", clock: "fan", atZero: "message", message: "It's out now." }, { align: "center" }),
            joinForm({ heading: "Hear it first", intro: "One email the moment it's out.", askName: false, buttonLabel: "Tell me when it's out" }, { width: "narrow" }),
          ]),
          thanks("You'll get an email the moment it's out."),
        ];
      case "links":
        return [
          step("Links", "links", [
            hero("", "{artist}", { artist: "", height: "short" }),
            make("links", { title: "", links: [{ url: "{link}", label: "" }] }),
            joinForm({ heading: "Stay close", intro: "New music and shows, straight to your inbox.", askName: false, buttonLabel: "Join the list" }, { width: "narrow" }),
          ]),
          thanks("Thanks for joining. You'll be the first to hear what's next."),
        ];
      case "tour":
        return [
          step("Tour", "tour", [
            hero("On tour", "{title}", { height: "short" }),
            make("shows", { title: "" }),
            joinForm(
              { heading: "Not near you?", intro: "Add your city and you'll hear first when a show is close.", askName: false, askCity: true, buttonLabel: "Tell me first" },
              { width: "narrow", spaceAbove: "l" },
            ),
          ]),
          thanks("You'll hear first when a show is close to you."),
        ];
      case "merch": {
        const offer = make("offer", { name: "{title}", price: "", description: "", buttonLabel: "Buy now", link: "{link}" });
        return [
          step("Shop", "shop", [
            hero("New merch", "{title}", { height: "short" }),
            offer,
            make("faq", {
              title: "Questions",
              questions: [
                { q: "When will my order arrive?", a: "" },
                { q: "What if it doesn't fit?", a: "" },
                { q: "Do you ship to my country?", a: "" },
              ],
            }),
            joinForm({ heading: "Hear about the next drop", askName: false, buttonLabel: "Join the list" }, { width: "narrow", spaceAbove: "l" }),
            make("bar", { label: "Get yours", action: "scroll", target: offer.id }),
          ]),
          thanks("You'll hear about the next drop first."),
        ];
      }
      case "list":
        return [
          step("Join", "join", [
            hero("Free for fans"),
            joinForm({ heading: "Where should we send it?", askName: true, buttonLabel: "Send it to me" }, { width: "narrow" }),
          ]),
          thanks("It's on its way."),
        ];
      case "blank":
        return [step("Page one", "page-one", [make("heading", {}, { align: "center" })])];
    }
  })();

  const { name } = STARTERS.find((s) => s.kind === kind)!;
  return { id: newId(), name, slug: kind === "blank" ? "new-page" : slugify(name), theme: DEFAULT_THEME, steps };
}

// Example words for empty gaps. checks.ts knows these and asks for them to be changed.
const EMPTY: Record<string, string> = { artist: "Your artist name", title: "Your title", link: "", date: "", photo: "", from: "us" };

function fillIn(v: unknown, words: Record<string, string>): unknown {
  // One pass, so words the artist typed are never read as gaps themselves.
  if (typeof v === "string") return v.replace(/\{(artist|title|link|date|photo|from)\}/g, (_, k: string) => words[k]);
  if (Array.isArray(v)) return v.map((x) => fillIn(x, words));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillIn(x, words)]));
  return v;
}

// The funnel with the artist's words in, named and addressed after them.
export function fillStarter(built: Funnel, details: StarterDetails, look?: Partial<Theme>): Funnel {
  const d = Object.fromEntries(Object.entries(details).map(([k, v]) => [k, (v ?? "").trim()]));
  const words = { ...EMPTY, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v)), from: d.artist || EMPTY.from };
  const own = d.title || (JSON.stringify(built.steps).includes('"title":"{artist}"') ? d.artist : "");
  const name = own || built.name;
  let slug = slugify(name);
  // Too short, or one of the site's own pages: say what it is as well.
  if (addressProblem(slug)) slug = slugify(`${name.slice(0, 40)} ${built.slug}`);
  if (addressProblem(slug)) slug = built.slug;
  return {
    ...built,
    name: name.slice(0, 120),
    slug,
    theme: { ...built.theme, ...look },
    steps: fillIn(built.steps, words) as Step[],
  };
}
