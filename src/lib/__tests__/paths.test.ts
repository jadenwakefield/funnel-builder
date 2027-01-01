// Fan paths (docs/FAN-PATHS.md): who gets which email, listening parties,
// applications, what new starters come with, and what the AI may change.
// Run: npm run test:checks
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildExtras, fillExtras, PAGE_LINK, PARTY_ID, pointAt, SURVEY_ID, SURVEY_LINK, type Kit } from "../../editor/extras.ts";
import { batches, rewrite, slots, usable, type Slot } from "../ai/words.ts";
import { calendarFile, canSave, cleanParty, DEFAULTS, partyMail, partyProblems, sayWhen, stage, type Party } from "../events/event.ts";
import { cleanEmails, dayOf, daysFor, problems } from "../mail/sequence.ts";
import { markPageLinks, pageIn } from "../site.ts";
import { application, ready, reply, surveyEmail, whatsWrong } from "../surveys/survey.ts";
import { asked, cleanWho, fits, meets, sayWho, whoProblem, type Who } from "../surveys/who.ts";
import type { Funnel } from "../types.ts";

const S = "11111111-1111-4111-8111-111111111111";
const Q = "22222222-2222-4222-8222-222222222222";
const who = (any: string[], rest = false): Who => ({ survey: S, q: Q, any, rest });
const said = (...a: string[]) => [{ id: Q, q: "?", a }];

test("an email goes to the fans who gave one of its answers", () => {
  assert.equal(fits(null, null), true);
  assert.equal(fits(who(["Yes"]), said("Yes")), true);
  assert.equal(fits(who(["Yes"]), said("No")), false);
  assert.equal(fits(who(["A", "B"]), said("C", "B")), true);
  assert.equal(fits(who(["Yes"]), null), false);
  assert.equal(fits(who(["Yes"], true), null), true, "and those who haven't answered, when asked for");
  assert.equal(fits(who(["Yes"], true), said("No")), false, "but not those who said something else");
  assert.equal(fits(who(["Yes"], true), []), true, "a skipped question counts as no answer");
  assert.equal(sayWho(who(["A", "B"], true)), "A, B or no answer yet");
});

test("what a browser sends as the audience is checked", () => {
  assert.equal(cleanWho({ survey: "x", q: Q, any: [] }), null);
  assert.deepEqual(cleanWho({ survey: S, q: Q, any: ["A", "A", 4, ""], rest: "yes", more: 1 }), who(["A"]));
  const list = [asked({ id: S, title: "Me", questions: [{ id: Q, kind: "yesno", text: "Yes?", help: "", options: [], must: false }] })];
  assert.equal(whoProblem(who(["Yes"]), list), null);
  assert.equal(sayWho(who(["Yes"]), list), 'Yes to "Yes?"', "a yes says what to");
  assert.match(whoProblem(who([]), list)!, /at least one/);
  assert.match(whoProblem(who(["Maybe"]), list)!, /"Maybe" isn't one/);
  assert.match(whoProblem(who(["Yes"]), [])!, /is gone/);
});

test("the backstage emails: music lovers and music makers each get their own, on the right days", () => {
  const { emails: made = [], survey } = buildExtras("backstage");
  assert.ok(survey);
  const emails = made.map((e) => (e.button_url === SURVEY_LINK ? { ...e, button_url: `https://x.test/s/${SURVEY_ID}` } : e));
  const [kind, , , spot] = survey.questions;
  const fan = (q: string, a: string): Who => ({ survey: SURVEY_ID, q, any: [a], rest: false });
  assert.deepEqual(daysFor(emails, fan(kind.id, "I love listening")), [0, null, 2, 5, null, 8, 12], "they've answered, so they aren't asked to");
  assert.deepEqual(daysFor(emails, fan(kind.id, "I make music")), [0, null, 2, null, 5, 8, 12]);
  assert.deepEqual(daysFor(emails, { survey: SURVEY_ID, q: kind.id, any: [], rest: true }), [0, 1, 3, 6, null, 9, 13], "no answer gets the listener's one");
  assert.deepEqual(daysFor(emails, fan(spot.id, "No")).at(5), null, "no show email for a fan who said no");
  assert.deepEqual(dayOf(emails), [0, 1, 3, 6, 6, 9, 13], "nobody waits for both the listener's and the maker's");
  assert.equal(meets(emails[3].who, emails[4].who), false, "nobody gets both");
  assert.equal(emails[0].who, null, "the first is for everyone");
  // Nothing to buy until the last one.
  assert.ok(emails.slice(0, -1).every((e) => !/\b(buy|book|merch|price)\b|\$/i.test(`${e.subject} ${e.body}`)));
});

test("every survey and party a starter brings is ready, bar what only the artist knows", () => {
  for (const kind of ["backstage", "feedback", "customsong", "privateshow"] as const) {
    const { survey } = fillExtras(buildExtras(kind), { price: "From $500" });
    assert.equal(whatsWrong(survey!), null, kind);
  }
  assert.match(whatsWrong(application("song"))!, /starting price/);
  assert.equal(ready(application("song").questions).length, 5);
  assert.equal(ready(application("show").questions).length, 5);
  const { party } = fillExtras(buildExtras("party"), { title: "First listen", date: "2027-03-04T08:00:00.000Z" }, "Australia/Perth");
  assert.deepEqual(partyProblems(party!, 0), ["Add the link where fans watch it."]);
  assert.equal(party!.zone, "Australia/Perth");
  const { emails, survey } = fillExtras(buildExtras("backstage"), { artist: "Sam $& Lee" });
  assert.ok(emails!.every((e) => e.body.endsWith("Sam $& Lee")), "the name goes in as typed");
  assert.deepEqual(problems(emails!, [asked({ id: SURVEY_ID, ...survey! })]).map((p) => p.number), [3, 4, 5, 6, 7], "the first two could go as they are");
});

test("stand-ins become the real survey, party and pages everywhere", () => {
  const { emails } = buildExtras("backstage");
  const real = pointAt(emails!, { survey: S, surveyUrl: `https://x.test/s/${S}`, pages: "https://x.test/f/pass" });
  const json = JSON.stringify(real);
  for (const left of [SURVEY_ID, PAGE_LINK, SURVEY_LINK, "invalid"]) assert.ok(!json.includes(left), left);
  assert.equal(real[0].button_url, "https://x.test/f/pass/backstage");
  assert.equal(real[1].button_url, `https://x.test/s/${S}`);
  assert.equal(real[3].who?.survey, S);
  assert.deepEqual(cleanEmails(real), real, "and it's a draft we'd accept");
  assert.equal(pointAt({ party: PARTY_ID }, { party: S }).party, S);
});

test("applications: the price is in the email, and yes and no are both kind and ready", () => {
  const s = { ...application("song"), price: "From $500" };
  const mail = surveyEmail(s, "https://x.test/s/1", "Sam");
  assert.match(mail.body, /From \$500/);
  assert.equal(mail.button_label, "Apply");
  for (const yes of [true, false]) assert.match(reply(yes, s.title, "Sam").body, /^Hi \{name\},[\s\S]+Sam$/);
  assert.equal(reply(false, s.title, "Sam").button_label, "");
});

const party: Party = { title: "First listen", about: "Us, live; and you", starts_at: "2027-03-04T08:00:00.000Z", zone: "Australia/Sydney", minutes: 60, watch_url: "https://youtu.be/x", replay_url: "", emails: {} };
test("a party opens 10 minutes early, and spots stop when it ends", () => {
  const at = Date.parse(party.starts_at!);
  const min = 60_000;
  assert.deepEqual([-11, -10, 0, 89, 90].map((m) => stage(party, at + m * min)), ["soon", "on", "on", "on", "over"]);
  assert.equal(canSave(party, at + 60 * min), true);
  assert.equal(canSave(party, at + 61 * min), false);
  assert.equal(sayWhen(party.starts_at!, party.zone), "Thursday 4 March at 7:00 pm (Sydney time)");
});

test("party emails say when, keep {name} for later, and only store what the artist changed", () => {
  const day = partyMail(party, "day");
  assert.match(day.body, /First listen is on Thursday 4 March at 7:00 pm/);
  assert.match(day.body, /\{name\}/);
  const clean = cleanParty({ ...party, watch_url: "javascript:alert(1)", zone: "Mars/One", minutes: 9999, emails: { day: DEFAULTS.day, hour: { ...DEFAULTS.hour, subject: "Now {song}" }, other: {} } });
  assert.deepEqual([clean.watch_url, clean.zone, clean.minutes, Object.keys(clean.emails)], ["", "Australia/Sydney", 600, ["hour"]]);
  assert.match(partyProblems(clean, 0).join(), /\{song\}/);
  assert.match(calendarFile({ ...party, starts_at: party.starts_at! }, "1", "https://x.test/e/1"), /DTSTART:20270304T080000Z[\s\S]+DESCRIPTION:Us\\, live\\; and you\\n\\n/);
});

test("only links to funnel pages say which fan came back", () => {
  const urls = { app: "https://app.test", site: "https://artist.test", links: "https://links.test" };
  const none = { app: "", site: "", links: "" };
  const mark = (t: string, host?: string) => markPageLinks(t, "https://app.test", "m=1", host, urls);
  assert.equal(mark("https://artist.test/pass/backstage"), "https://artist.test/pass/backstage?m=1");
  assert.equal(mark("Go to https://artist.test/pass."), "Go to https://artist.test/pass?m=1.");
  assert.equal(mark("https://artist.test/pass?a=2&m=9"), "https://artist.test/pass?a=2&m=1");
  for (const other of ["https://artist.test/privacy", "https://artist.test/photo.jpg", "https://other.test/pass", "https://artist.test"]) assert.equal(mark(other), other);
  // Link names, and the artist's own web address (only theirs).
  assert.equal(mark("https://links.test/mia/pass/backstage"), "https://links.test/mia/pass/backstage?m=1");
  assert.equal(mark("https://app.test/a/mia/pass"), "https://app.test/a/mia/pass?m=1");
  assert.equal(mark("https://fans.mia.test/pass", "fans.mia.test"), "https://fans.mia.test/pass?m=1");
  for (const other of ["https://fans.mia.test/pass", "https://links.test/mia", "https://links.test/mia/privacy"]) assert.equal(mark(other), other);
  // A link to the shared address from before it changed.
  const moved = { ...urls, oldLinks: ["old.test"] };
  assert.deepEqual(pageIn("https://old.test/mia/pass", "https://app.test", null, moved), { at: { handle: "mia" }, slug: "pass", step: null });
  assert.equal(markPageLinks("https://old.test/mia/pass", "https://app.test", "m=1", null, moved), "https://old.test/mia/pass?m=1");
  assert.equal(pageIn("https://old.test/mia/pass", "https://app.test", null, urls), null);
  const find = (url: string, host?: string) => pageIn(url, "https://app.test", host, urls);
  assert.deepEqual(find("https://artist.test/Pass/backstage?x=1"), { at: {}, slug: "pass", step: "backstage" });
  assert.deepEqual(find("https://links.test/Mia/pass"), { at: { handle: "mia" }, slug: "pass", step: null });
  assert.deepEqual(find("https://app.test/a/mia/pass/two/"), { at: { handle: "mia" }, slug: "pass", step: "two" });
  assert.deepEqual(find("https://fans.mia.test/pass", "fans.mia.test"), { at: { host: "fans.mia.test" }, slug: "pass", step: null });
  assert.deepEqual(pageIn("http://localhost:3000/f/pass", "http://localhost:3000", null, none), { at: {}, slug: "pass", step: null });
  assert.deepEqual(pageIn("http://localhost:3000/a/mia/pass", "http://localhost:3000", null, none), { at: { handle: "mia" }, slug: "pass", step: null });
  for (const other of ["https://artist.test/privacy", "https://artist.test.evil.test/pass", "https://fans.mia.test/pass", "https://links.test/mia", "https://open.spotify.com/a/b", ""]) assert.equal(find(other), null, other);
});

const slot = (text: string, max = 2000): Slot => ({ id: "a", what: "", text, max });
test("AI: made-up numbers, links and gaps are thrown away, and so are lost names", () => {
  const facts = "I'm from Newcastle. I wrote Harbour in 2019.";
  const from = slot("Hi {name},\n\n{What was going on?}\n\nSam");
  const ok = (given: unknown, s = from) => usable(s, given, facts);
  assert.equal(ok("Hi {name},\n\nI wrote it in 2019, in Newcastle.\n\nSam"), "Hi {name},\n\nI wrote it in 2019, in Newcastle.\n\nSam");
  assert.ok(ok("Hi {name},\n\n{What was going on?}\n\nSam."), "a gap can stay");
  assert.equal(ok("Hi {name}, I wrote it in 2018."), null, "a year nobody told us");
  assert.equal(ok("Hi {name}, 3 million of you listened."), null);
  assert.equal(ok("Hi there, I wrote it."), null, "{name} has to stay");
  assert.equal(ok("Hi {name}, {Tell a story}"), null, "no new gaps");
  assert.equal(ok("Hi {name}, {What was"), null, "or half ones");
  assert.equal(ok("Hi {name}, see https://evil.test"), null);
  assert.equal(ok("Hi {name}, write to me@evil.test"), null);
  assert.equal(ok("Words", slot("See https://a.test")), null, "and links that were there stay");
  assert.equal(ok("Too long", slot("Short", 5)), null);
  assert.equal(ok("Two\nlines", slot("A heading", 80)), null);
  assert.equal(ok("One — two", slot("A heading", 80)), "One, two");
  for (const bad of ["", "  ", null, 4, undefined]) assert.equal(ok(bad), null);
});

test("AI: it only ever sees and changes words, never links, prices or answers", () => {
  const steps = [{ id: "s", name: "Join", slug: "join", blocks: [{ id: "h", type: "hero", props: { artist: "Sam", title: "T", eyebrow: "Pass" } }, { id: "p", type: "heading", props: { text: "From $500" } }, { id: "p2", type: "heading", props: { text: "Your starting price" } }, { id: "c", type: "columns", props: {}, children: [[{ id: "t", type: "text", props: { text: "Hello", size: "big" } }]] }] }];
  const kit = { funnel: { steps } as unknown as Funnel, extras: fillExtras(buildExtras("customsong"), { price: "From $500" }) } as Kit;
  const ids = slots(kit).map((s) => s.id);
  assert.deepEqual(ids, ["h.eyebrow", "t.text", "survey.title", "survey.intro", "survey.thanks"]);
  const all = new Map<string, unknown>([...ids.map((id): [string, string] => [id, "New"]), ["survey.price", "From $1"], ["h.title", "Hacked"]]);
  const done = rewrite(kit, all, "");
  assert.equal(done.changed, 5);
  assert.equal(done.kit.funnel.steps[0].blocks[3].children![0][0].props.text, "New", "inside columns too");
  assert.equal(done.kit.funnel.steps[0].blocks[0].props.title, "T");
  assert.equal(done.kit.extras.survey!.price, "From $500");
  assert.deepEqual(done.kit.extras.survey!.questions, kit.extras.survey!.questions);
  assert.equal((steps[0].blocks[0].props as { eyebrow: string }).eyebrow, "Pass", "and the first one isn't touched");
  assert.equal(rewrite(kit, new Map(), "").changed, 0);
  assert.equal(rewrite(kit, new Map(), "").answered, 0, "no answer at all is a failure");
  const same = rewrite(kit, new Map(slots(kit).map((x) => [x.id, x.text])), "");
  assert.ok(same.answered > 0 && same.changed === 0, "our words handed back unchanged is not");
});

test("AI: the work is split up, with each subject beside its own email", () => {
  const kit = { funnel: { steps: [] } as unknown as Funnel, extras: buildExtras("backstage") } as Kit;
  const list = slots(kit);
  const parts = batches(list);
  assert.equal(parts.length, 3);
  assert.deepEqual(parts.flat().map((s) => s.id).sort(), list.map((s) => s.id).sort());
  for (const p of parts.slice(1)) for (const s of p) assert.ok(p.some((x) => x.id === s.id.replace(/subject$/, "body")));
});
