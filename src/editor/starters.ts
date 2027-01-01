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
import { PARTY_ID, SURVEY_ID } from "./extras.ts";
import { DEFAULT_THEME } from "./theme.ts";

export type StarterKind = "video" | "circle" | "song" | "feedback" | "soon" | "tour" | "links" | "merch" | "list" | "backstage" | "party" | "customsong" | "privateshow" | "blank";
export type StarterDetails = { artist?: string; title?: string; link?: string; date?: string; photo?: string; price?: string; gift?: string };
// plays: the link has to be one our player can play. gift: the page promises it, so it's asked for up front.
type Asks = { title?: { label: string; placeholder: string }; link?: { label: string; placeholder: string; plays?: boolean }; gift?: { label: string }; date?: { label: string }; price?: { label: string; placeholder: string } };

export type Starter = { kind: StarterKind; name: string; about: string; good: string; asks: Asks };

export const STARTERS: Starter[] = [
  {
    kind: "video",
    name: "Music video",
    about: "Fans watch, unlock a fan pack, then join your list.",
    good: "Turning views into fans you can reach",
    asks: { title: { label: "Song title", placeholder: "Blinding Lights" }, link: { label: "Video link", placeholder: "https://youtube.com/watch?v=...", plays: true }, gift: { label: "Link to your fan pack" } },
  },
  {
    kind: "circle",
    name: "Invite fans to your inner circle",
    about: "Fans join with their name, email and country, and can add a mobile.",
    good: "Sending to fans in your DMs",
    asks: {},
  },
  {
    kind: "song",
    name: "New song",
    about: "Fans listen for 30 seconds to unlock a free download.",
    good: "Release week",
    asks: { title: { label: "Song title", placeholder: "Blinding Lights" }, link: { label: "Song link", placeholder: "https://open.spotify.com/track/...", plays: true }, gift: { label: "Link to the free download" } },
  },
  {
    kind: "feedback",
    name: "Song feedback",
    about: "Fans watch, press Love it or Not for me, then see your custom songs and merch.",
    good: "Emailing the story behind one song at a time",
    asks: { title: { label: "Song title", placeholder: "Blinding Lights" }, link: { label: "Video link", placeholder: "https://youtube.com/watch?v=...", plays: true } },
  },
  {
    kind: "backstage",
    name: "Backstage pass",
    about: "Fans join, tell you who they are, then step into your story and three songs. Emails that suit them follow.",
    good: "Turning a new follower into somebody who knows you",
    asks: {},
  },
  {
    kind: "party",
    name: "Listening party",
    about: "Fans save a spot, get reminded, then hear it live with you.",
    good: "Playing a song before it's out",
    asks: { title: { label: "What are you calling it?", placeholder: "First listen: Blinding Lights" }, date: { label: "When is it?" } },
  },
  {
    kind: "soon",
    name: "Coming soon",
    about: "A countdown to release day, and a list to tell on the day.",
    good: "The weeks before a release",
    asks: { title: { label: "Song or album title", placeholder: "Blinding Lights" }, date: { label: "Release date and time" } },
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
    asks: { title: { label: "Tour name", placeholder: "The Eras Tour" } },
  },
  {
    kind: "merch",
    name: "Merch drop",
    about: "One product, the questions people ask, and a buy button that stays in reach.",
    good: "A new shirt, vinyl or bundle",
    asks: { title: { label: "What are you selling?", placeholder: "Blinding Lights tee" }, link: { label: "Shop link", placeholder: "https://..." } },
  },
  {
    kind: "list",
    name: "Join the list",
    about: "One free thing for an email. The shortest path to a new fan.",
    good: "Ads, and shows where you say it from the stage",
    asks: { title: { label: "What do they get?", placeholder: "The acoustic version" }, gift: { label: "Link to it" } },
  },
  {
    kind: "customsong",
    name: "Custom song",
    about: "Fans see your starting price, then apply. You say yes or no to each one.",
    good: "Writing for a wedding, a birthday or somebody they miss",
    asks: { price: { label: "Your starting price", placeholder: "From $500" } },
  },
  {
    kind: "privateshow",
    name: "Private show",
    about: "Fans see your starting price, tell you about the night, and you pick the ones you want.",
    good: "House shows, weddings and work parties",
    asks: { price: { label: "Your starting price", placeholder: "From $1,500" } },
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
        const form = joinForm({ gift: "{gift}", display: "card", heading: "Where should we send it?", askName: true, buttonLabel: "Send it to me" });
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
      // For a link sent in a chat: the form is right there, and the last page sends them back to it.
      case "circle":
        return [
          step("Join", "join", [
            hero("Free to join", "Join {artist}'s Inner Circle", { artist: "", height: "short" }),
            joinForm(
              {
                heading: "",
                intro: "",
                askName: true,
                askPhone: true,
                phoneCountry: true,
                buttonLabel: "Join for free",
                successMessage: "You're in. Head back to our chat and let me know.",
                welcomeSubject: "You're in",
                welcomeBody: "Hi {name},\n\nWelcome to my Inner Circle. Good to have you here.\n\nYou'll hear about new music, merch and shows from me first.\n\nIf you haven't already, head back to our chat and let me know you're in.\n\n{artist}",
              },
              { width: "narrow", spaceAbove: "none" },
            ),
            make("text", { text: "**What you get**\nNew releases first\nFirst look at new merch\nNews about shows" }, { align: "center", width: "narrow", spaceAbove: "s" }),
          ]),
          step("You're in", "thanks", [make("inbox", { title: "You're in", message: "Head back to our chat and let me know." })], thanksId),
        ];
      case "song": {
        const song = make("music", { embed: "{link}", title: "{title}" });
        const form = joinForm({ gift: "{gift}", display: "card", heading: "Where should we send it?", askName: true, buttonLabel: "Send it to me" });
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
      // Whichever button they press, they get the same thank-you page.
      case "feedback":
        return [
          step("Watch", "watch", [
            hero("Watch the video", "{title}", { height: "short" }),
            make("video", { url: "{link}", title: "{title}" }),
            make("survey", { survey: SURVEY_ID, after: thanksId, skip: false }, { width: "narrow", spaceAbove: "l" }),
          ]),
          step(
            "Thanks",
            "thanks",
            [
              make("heading", { text: "Thanks for the feedback", size: "big" }, { align: "center" }),
              intro("Would you like a custom song, or the official merch?"),
              make("offer", { name: "A custom song", price: "", description: "Written for you, about whatever you want it to say.", buttonLabel: "Ask for a custom song", link: "" }),
              make("offer", { name: "Official {title} merch", price: "", description: "", buttonLabel: "Buy the merch", link: "" }),
              make(
                "form",
                { display: "inline", newOnly: true, heading: "Not on my list yet?", intro: "Get the stories behind the songs in your inbox.", askName: true, buttonLabel: "Join the list", consentText: "By joining, you agree to get emails from {from}. You can unsubscribe any time." },
                { width: "narrow", spaceAbove: "l" },
              ),
            ],
            thanksId,
          ),
        ];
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
            joinForm({ gift: "{gift}", heading: "Where should we send it?", askName: true, buttonLabel: "Send it to me" }, { width: "narrow" }),
          ]),
          thanks("It's on its way."),
        ];
      case "backstage": {
        const askId = newStepId();
        const insideId = newStepId();
        const heading = (text: string) => make("heading", { text, size: "medium" }, { spaceAbove: "l" });
        // One song and the story behind it.
        const story = (song: string, gap: string) => [heading(song), make("music", { embed: "", title: "" }), make("text", { text: gap })];
        return [
          step("Join", "join", [
            hero("Backstage pass", "Come backstage"),
            intro("Where the music comes from, and three songs with the story behind each one. It's for people on my list, and it's free."),
            joinForm({ heading: "Where should I send your pass?", askName: true, buttonLabel: "Get my pass", afterStep: askId }, { width: "narrow" }),
          ]),
          step("Questions", "hello", [make("survey", { survey: SURVEY_ID, after: insideId, skip: true })], askId),
          step(
            "Backstage",
            "backstage",
            [
              make("pass", { artist: "{artist}", note: "Welcome in. Have a look around." }),
              heading("How it started"),
              make("text", { text: "{Where are you from, and how did music start for you?}\n\n{What keeps you making it?}" }),
              ...story("{Your first song}", "{What was going on when you wrote it?}"),
              ...story("{Your second song}", "{Tell its story the way you'd tell a friend}"),
              ...story("{Your third song}", "{Which line means the most to you, and why?}"),
              heading("Before you go"),
              make("text", { text: "{One thing they can buy, book or come to, and why you made it}" }),
              make("button", { label: "Have a look", action: "url", url: "" }),
            ],
            insideId,
          ),
        ];
      }
      case "party":
        return [
          step("Save a spot", "party", [
            hero("Listening party", "{title}", { height: "short" }),
            make("party", { party: PARTY_ID }),
            joinForm({ heading: "Save your spot", intro: "You'll get a reminder the day before, and another an hour before.", askName: true, buttonLabel: "Save my spot", welcome: false }, { width: "narrow" }),
          ]),
          step("You're in", "thanks", [make("party", { party: PARTY_ID }), make("button", { label: "Bring a friend", action: "share" })], thanksId),
        ];
      case "customsong":
      case "privateshow": {
        const song = kind === "customsong";
        const applyId = newStepId();
        return [
          step("Start", "start", [
            hero(song ? "Made for you" : "Live at your place", song ? "A song written for you" : "A private show", { height: "short" }),
            make("heading", { text: "{price}", size: "medium" }, { align: "center" }),
            intro(song ? "Tell me who it's for and what it should say. I read every application myself, and I only take on the ones I can do justice." : "Tell me about the night. I read every application myself, and I'll tell you either way."),
            joinForm({ heading: "First, who are you?", askName: true, buttonLabel: "Start my application", afterStep: applyId, welcome: false }, { width: "narrow" }),
          ]),
          step("Apply", "apply", [make("survey", { survey: SURVEY_ID, after: "", skip: false })], applyId),
        ];
      }
      case "blank":
        return [step("Page one", "page-one", [make("heading", {}, { align: "center" })])];
    }
  })();

  const { name } = STARTERS.find((s) => s.kind === kind)!;
  const called = kind === "circle" ? "Inner Circle" : name; // the starter's name says what it's for, not what to call the page
  return { id: newId(), name: called, slug: kind === "blank" ? "new-page" : slugify(called), theme: DEFAULT_THEME, steps };
}

// Example words for empty gaps. checks.ts knows these and asks for them to be changed.
const EMPTY: Record<string, string> = { artist: "Your artist name", title: "Your title", link: "", date: "", photo: "", gift: "", price: "Your starting price", from: "us" };

function fillIn(v: unknown, words: Record<string, string>): unknown {
  // One pass, so words the artist typed are never read as gaps themselves.
  if (typeof v === "string") return v.replace(/\{(artist|title|link|date|photo|gift|price|from)\}/g, (_, k: string) => words[k]);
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
