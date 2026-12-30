// "Before you go live": finds what's broken or unfinished in a funnel, in
// plain words. Pure (no browser, no database), so it runs as the artist types
// and in Node's test runner.
//
//   fix  a fan would hit it: a button that does nothing, an unlock that can
//        never open, words left from the example.
//   tip  works, but could be better.

import { findTest, withVersion } from "./abtest.ts";
import { consentLine } from "./consent.ts";
import { parseEmbed } from "./embeds.ts";
import { momentOf } from "./moment.ts";
import { showDay, upcoming } from "./shows.ts";
import { allBlocks } from "./tree.ts";
import { text } from "./versions.ts";
import type { Block, Funnel, Props, Step } from "./types";

export type Issue = { level: "fix" | "tip"; message: string; stepId: string; blockId?: string; version?: "b"; does?: "sender" };

// The artist's surveys and listening parties. problem: why fans can't use it yet.
export type OwnThing = { id: string; name: string; problem: string | null; closed: boolean };
// offerDomain: they could connect a domain of their own, and haven't.
// needsSender: they haven't said who their emails are from, so none can go out yet.
export type Own = { surveys: OwnThing[]; parties: OwnThing[]; needsSender?: { loginEmail: string; inboxDomain: string | null } | null; offerDomain?: boolean };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isWeb = (v: unknown) => /^https?:\/\/\S+\.\S+/i.test(str(v));
const isLink = (v: unknown) => isWeb(v) || /^(mailto:|tel:)\S+/i.test(str(v));
const quote = (v: string) => `"${v.length > 40 ? `${v.slice(0, 39).trimEnd()}…` : v}"`;

// Artists paste either the number or the whole code Meta gives them.
export const pixelIdFrom = (v: string) => /fbq\(\s*['"]init['"]\s*,\s*['"](\d+)/.exec(v)?.[1] ?? v.trim();
export const isPixelId = (v: string) => /^\d{5,20}$/.test(v);

const VIDEO = new Set(["youtube", "vimeo", "mp4"]);

// Does this song or video block have something to play?
function plays(b: Block): boolean {
  if (b.type === "music") return parseEmbed(str(b.props.embed)) !== null;
  const e = parseEmbed(str(b.props.url));
  return b.type === "video" && !!e && VIDEO.has(e.provider);
}

// Words a new block or example funnel starts with, that no fan should read.
const EXAMPLE: Partial<Record<Block["type"], Record<string, string[]>>> = {
  hero: { artist: ["Your artist name"], title: ["Song title", "Your title"] },
  heading: { text: ["Your headline here", "Your starting price"] },
  pass: { artist: ["Your artist name"] },
  text: { text: ["Write something here.", "Write something here. Use **bold**, *italic* and [links](https://example.com)."] },
  offer: { name: ["Tour shirt", "Your title"] },
};

// Where a starter leaves a gap that only the artist can fill, like {Your first song}.
const GAPS: Partial<Record<Block["type"], string[]>> = { hero: ["title", "eyebrow"], heading: ["text"], text: ["text"], button: ["label"], pass: ["note", "joinText"], form: ["heading", "intro"], inbox: ["message"] };
const GAP = /\{[A-Z][^{}\n]{3,}\}/;

// Blocks whose props hold a button action (src/blocks/button).
// The Reward block's default list (src/blocks/reward).
const EXAMPLE_REWARD = "Behind-the-scenes video\nExclusive photo pack\nEarly access to new music";

const ACTS = new Set<Block["type"]>(["button", "reward", "bar"]);

const rows = (v: unknown): Props[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

// With an A/B test on, both versions are checked: half the fans get each.
// `own` is left out while it's still loading, so nothing is wrongly called missing.
export function checkFunnel(funnel: Funnel, now = Date.now(), own?: Own | null): Issue[] {
  const test = findTest(funnel);
  if (!test) return checkPages(funnel, now, own);
  const a = checkPages(withVersion(funnel, "a"), now, own);
  const b = checkPages(withVersion(funnel, "b"), now, own)
    .filter((i) => !a.some((x) => x.message === i.message && x.blockId === i.blockId))
    .map((i): Issue => ({ ...i, message: `Version B: ${i.message}`, version: "b" }));
  if (text(test.block.props) === text(test.block.test.props)) {
    b.push({ level: "fix", message: "Version B is the same as version A, so there's nothing to test. Change something in it.", stepId: test.step.id, blockId: test.block.id, version: "b" });
  }
  const all = [...a, ...b];
  return [...all.filter((i) => i.level === "fix"), ...all.filter((i) => i.level === "tip")];
}

function checkPages(funnel: Funnel, now: number, own?: Own | null): Issue[] {
  const out: Issue[] = [];
  const steps = funnel.steps;
  const hasStep = (id: unknown) => steps.some((s) => s.id === id);
  const everything = steps.flatMap((s) => allBlocks(s.blocks));
  const forms = everything.filter((b) => b.type === "form");
  const reached = new Set<string>(steps[0] ? [steps[0].id] : []);

  steps.forEach((step, at) => {
    const blocks = allBlocks(step.blocks);
    const byId = new Map(blocks.map((b) => [b.id, b]));
    const add = (level: Issue["level"], message: string, block?: Block) => out.push({ level, message, stepId: step.id, blockId: block?.id });

    if (blocks.length === 0) add("fix", "This page is empty.");

    for (const b of blocks) {
      const p = b.props;

      if (ACTS.has(b.type)) checkAction(b, p, step, at);

      switch (b.type) {
        case "video":
        case "music":
          if (!plays(b)) {
            const raw = str(b.type === "video" ? p.url : p.embed);
            const what = b.type === "video" ? "video" : "song";
            add("fix", raw ? `The ${what} link isn't one that can play here.` : `There's no ${what} yet. Paste its link.`, b);
          }
          break;
        case "image":
          if (!str(p.src)) add("fix", "This image block has no photo, so fans won't see it.", b);
          else if (!str(p.alt)) add("tip", "Describe this photo, so fans who use a screen reader know what it shows.", b);
          break;
        case "offer":
          if (!isWeb(p.link)) add("fix", `${quote(str(p.buttonLabel) || "Buy now")} on ${quote(str(p.name) || "the offer")} does nothing yet. Add its link.`, b);
          break;
        case "countdown":
          if (p.mode === "fixed") {
            const t = momentOf(str(p.date), p.clock === "fan" ? "fan" : "same");
            if (t === null) add("fix", "The countdown has no end date.", b);
            else if (t <= now) add("fix", "The countdown's end date has already passed.", b);
          }
          if (p.mode !== "fixed") add("tip", "This timer starts fresh for each fan. Only use it if the offer really ends for them at zero, or give it a fixed date.", b);
          if (p.atZero === "step") {
            if (hasStep(p.step)) reached.add(str(p.step));
            else add("fix", "Pick the page the countdown goes to at zero.", b);
          }
          break;
        case "form":
          checkForm(b, p, blocks);
          break;
        case "survey":
          checkOwn(b, str(p.survey), "survey", own?.surveys);
          if (str(p.after)) {
            if (!hasStep(p.after)) add("fix", "Pick the page fans go to after the survey.", b);
            else if (p.after === step.id) add("fix", "The survey goes to the page it's already on.", b);
            else reached.add(str(p.after));
          }
          if (forms.length === 0) add("fix", "Fans need to join before they can answer, and there's no email form.", b);
          break;
        case "party":
          checkOwn(b, str(p.party), "listening party", own?.parties);
          // Fine without a form here if they can join on another page that has it.
          if (!steps.some((s) => { const on = allBlocks(s.blocks); return on.some((x) => x.type === "form") && on.some((x) => x.type === "party" && x.props.party === p.party); })) add(forms.length ? "tip" : "fix", forms.length ? "Add an email form to this page, so new fans can save a spot without leaving it." : "Fans need to join to save a spot, and there's no email form.", b);
          break;
        case "pass":
          if (forms.length === 0) add("fix", "The backstage pass sends people to join, but there's no email form.", b);
          break;
        case "inbox":
          if (str(p.extraLabel) && !isWeb(p.extraUrl)) add("fix", `The ${quote(str(p.extraLabel))} button needs a link before it shows.`, b);
          if (!str(p.extraLabel) && isWeb(p.extraUrl)) add("tip", "The extra button has a link but no words, so it doesn't show.", b);
          break;
      }

      checkList(b, p);
      if (b.type === "reward" && str(p.items) === EXAMPLE_REWARD) add("tip", "Check the list of what fans get. It's still the example, and they'll expect every item.", b);

      for (const [key, words] of Object.entries(EXAMPLE[b.type] ?? {})) {
        if (words.includes(str(p[key]))) add("fix", `This still has the example words: ${quote(str(p[key]))}.`, b);
      }
      for (const key of GAPS[b.type] ?? []) {
        const gap = str(p[key]).match(GAP);
        if (gap) add("fix", `Fill in the gap: ${gap[0]}`, b);
      }
      if (b.style?.hideOnPhone && b.style?.hideOnDesktop) add("tip", "This block is hidden on phones and on bigger screens, so nobody sees it.", b);

      checkUnlock(b);
    }

    function checkAction(b: Block, p: Props, s: Step, i: number) {
      const name = `The ${quote(str(p.label) || "Continue")} button`;
      switch (p.action) {
        case "next":
          if (steps[i + 1]) reached.add(steps[i + 1].id);
          else add("fix", `${name} goes to the next page, but this is the last page.`, b);
          break;
        case "step":
          if (!hasStep(p.step)) add("fix", `${name} doesn't have a page to go to.`, b);
          else if (p.step === s.id) add("fix", `${name} goes to the page it's already on.`, b);
          else reached.add(str(p.step));
          break;
        case "url":
          if (!isLink(p.url)) add("fix", `${name} needs a full link, like https://example.com.`, b);
          break;
        case "scroll":
          if (!byId.has(str(p.target))) add("fix", `${name} doesn't have a block to scroll to.`, b);
          break;
        case "form":
          if (byId.get(str(p.form))?.type !== "form") add("fix", `${name} doesn't have an email form to open.`, b);
          break;
      }
    }

    function checkOwn(b: Block, id: string, what: string, list?: OwnThing[]) {
      if (!id) return add("fix", `Pick which ${what} this is.`, b);
      if (!list) return;
      const it = list.find((x) => x.id === id);
      if (!it) add("fix", `The ${what} on this page has been deleted. Pick another one.`, b);
      else if (it.closed) add("fix", `${quote(it.name)} is closed, so fans can't use it. Open it again, or pick another one.`, b);
      else if (it.problem) add("fix", `${quote(it.name)} isn't finished. ${it.problem}`, b);
    }

    function checkForm(b: Block, p: Props, all: Block[]) {
      const openers = all.filter((x) => ACTS.has(x.type) && x.props.action === "form" && x.props.form === b.id);
      if (p.display === "popup" && openers.length === 0) add("fix", "Nothing opens this pop-up form, so fans can't join. Set a button to open it.", b);
      if (p.display === "card" && !openers.some((x) => x.type === "reward")) add("fix", "This form shows inside a Reward card, but no Reward card opens it.", b);
      if (p.after === "step") {
        if (hasStep(p.afterStep)) reached.add(str(p.afterStep));
        else add("fix", "Pick the page fans go to after they join.", b);
      }
      if (str(p.gift) && !isWeb(p.gift)) add("fix", "The gift needs a full link, like https://example.com/song.zip. Fans get no download until it does.", b);
      // The page offers them something, and nothing here hands it over: a broken promise, not a nice-to-have.
      if (!str(p.gift) && (openers.some((x) => x.type === "reward") || /\b(send|download)\b/i.test(str(p.buttonLabel)))) {
        add("fix", "Fans are promised something here, but they'd get nothing. Add its link under \"Gift to send\", and it goes in their welcome email too.", b);
      }
      if (!/unsubscribe/i.test(consentLine(p))) add("tip", "Tell fans in the consent text that they can unsubscribe.", b);
    }

    // Blocks made of rows: links, shows, quotes, questions.
    function checkList(b: Block, p: Props) {
      if (b.type === "links") {
        const all = rows(p.links);
        const bad = all.filter((l) => str(l.url) && !isWeb(l.url));
        for (const l of bad) add("fix", `${quote(str(l.label) || str(l.url))} needs a full link, like https://example.com.`, b);
        if (!all.some((l) => str(l.url))) add("fix", "There are no links yet.", b);
      }
      if (b.type === "shows") {
        const all = rows(p.shows);
        if (!all.some((s) => str(s.date) || str(s.city) || str(s.venue))) add("fix", "There are no shows yet.", b);
        else if (all.every((s) => showDay(str(s.date))) && upcoming(all.map((s) => ({ date: str(s.date) })), now).length === 0) add("tip", "Every show here has passed.", b);
        for (const s of all) {
          const name = quote(str(s.city) || str(s.venue) || "A show");
          if (str(s.link) && !isWeb(s.link)) add("fix", `The ticket link for ${name} needs to be a full link.`, b);
          else if (!str(s.link) && (str(s.city) || str(s.venue)) && (s.status === "sale" || s.status === "low")) add("tip", `${name} is on sale but has no ticket link.`, b);
        }
      }
      if (b.type === "quotes" && !rows(p.quotes).some((q) => str(q.text))) add("fix", "There are no quotes yet.", b);
      if (b.type === "faq") {
        const all = rows(p.questions);
        if (!all.some((q) => str(q.q) && str(q.a))) add("fix", "There are no questions with answers yet.", b);
        else for (const q of all) if (str(q.q) && !str(q.a)) add("tip", `${quote(str(q.q))} has no answer, so it doesn't show.`, b);
      }
    }

    function checkUnlock(b: Block) {
      for (const t of b.unlock?.when ?? []) {
        if (t.kind === "listened") {
          const media = byId.get(t.blockId);
          if (!media) add("fix", "This never unlocks: pick the song or video it waits for.", b);
          else if (!plays(media)) add("fix", "This never unlocks: the song or video it waits for can't play yet.", b);
        } else if (t.kind === "clicked") {
          if (!byId.has(t.blockId)) add("fix", "This never unlocks: pick the button it waits for.", b);
        } else if (t.kind === "countdown_ended") {
          if (byId.get(t.blockId)?.type !== "countdown") add("fix", "This never unlocks: pick the countdown it waits for.", b);
        } else if (t.kind === "joined" && forms.length === 0) {
          add("fix", "This never unlocks: it waits for fans to join, but there's no email form.", b);
        }
      }
    }
  });

  // Whole-funnel tips, shown on the first page.
  const first = steps[0];
  if (first) {
    for (const s of steps) {
      if (!reached.has(s.id)) out.push({ level: "tip", message: `Nothing leads to ${quote(s.name)}. Fans only find it if you send them its link.`, stepId: s.id });
    }
    if (forms.length === 0) out.push({ level: "tip", message: "There's no email form, so you won't collect any fans.", stepId: first.id });
    if (own?.needsSender && forms.some((f) => f.props.welcome !== false)) out.push({ level: "fix", message: "Fans won't get your welcome email yet. Say who it's from.", stepId: first.id, does: "sender" });
    const top = allBlocks(first.blocks);
    const picture = str(funnel.theme.shareImage) || top.some((b) => (b.type === "hero" && str(b.props.image)) || (b.type === "video" && parseEmbed(str(b.props.url))?.provider === "youtube"));
    const pixel = str(funnel.theme.pixelId);
    if (pixel && !isPixelId(pixel)) out.push({ level: "fix", message: "The Meta Pixel ID isn't right, so your ads won't be measured. It's a number, 5 to 20 digits.", stepId: first.id });
    if (!picture) out.push({ level: "tip", message: "Add a picture under \"When the link is shared\", so the link stands out in messages.", stepId: first.id });
  }

  return [...out.filter((i) => i.level === "fix"), ...out.filter((i) => i.level === "tip")];
}
