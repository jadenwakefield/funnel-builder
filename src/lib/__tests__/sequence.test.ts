import assert from "node:assert/strict";
import test from "node:test";
import type { Block } from "../types";
import { renderMail, whatsWrong } from "../mail/render.ts";
import { asMail, blankEmail, cleanEmails, dayOf, giftIn, moveEmail, outline, problems, problemWith, removeEmail, sameEmails } from "../mail/sequence.ts";

const sender = { fromName: "Test Artist", replyTo: "artist@x.test", address: "" };
const reader = { name: "Sam", unsubscribeUrl: "https://b.test/u/1" };
const ready = (subject: string, wait = 2) => blankEmail({ subject, body: "Hi {name},\n\nWords.", wait });
const block = (type: string, props: Record<string, unknown>, children?: Block[][]) => ({ id: "b", type, props, children }) as unknown as Block;

test("the ready-made outline is six emails over two weeks", () => {
  const emails = outline("Test Artist", "First Song");
  assert.deepEqual(dayOf(emails), [0, 2, 4, 7, 10, 14]);
  assert.equal(new Set(emails.map((e) => e.id)).size, 6);
  assert.deepEqual(cleanEmails(emails), emails); // nothing in it is too long to save
  assert.ok(emails[1].subject.includes("First Song"));
});

test("the outline can't go out until its gaps are filled in", () => {
  assert.deepEqual(problems(outline("Test Artist", "First Song")).map((p) => p.number), [2, 3, 4, 5, 6]);
  assert.equal(problems(outline("", "")).length, 6); // even the welcome, when we don't know their name
  assert.match(problemWith(blankEmail({ subject: "S", body: "Hi {name},\n\n{Tell its\nstory}" }))!, /^Fill in the gap: \{Tell its story\}$/);
  assert.equal(problemWith(ready("Fine")), null);
});

test("the outline mentions a download only when there is one", () => {
  assert.ok(!/download/i.test(outline("A", "S")[0].body));
  assert.match(outline("A", "S", true)[0].body, /Your download is below/);
});

test("whichever email is first goes straight away, after moving or deleting", () => {
  const [a, b, c] = [ready("a", 0), ready("b", 3), ready("c", 5)];
  const list = [a, b, c];
  assert.deepEqual(moveEmail(list, 2, 0).map((e) => [e.subject, e.wait]), [["c", 0], ["a", 2], ["b", 3]]);
  assert.deepEqual(moveEmail(list, 0, 2).map((e) => e.subject), ["b", "c", "a"]);
  assert.equal(moveEmail(list, 0, 3), list);
  assert.equal(moveEmail(list, 1, 1), list);
  assert.deepEqual(removeEmail(list, a.id).map((e) => [e.subject, e.wait]), [["b", 0], ["c", 5]]);
  assert.deepEqual(removeEmail([a], a.id), []);
  assert.deepEqual(list.map((e) => e.wait), [0, 3, 5]); // the list they had is left alone
});

test("only sound emails are saved, and half-written ones are kept", () => {
  const e = ready("a");
  assert.equal(cleanEmails("nope"), null);
  assert.equal(cleanEmails([{ ...e, id: "1" }]), null);
  assert.equal(cleanEmails([e, e]), null); // the same email twice
  const [first, second] = cleanEmails([{ ...e, wait: 9 }, { ...ready("x".repeat(500)), wait: 9999, extra: "no" }])!;
  assert.equal(first.wait, 0);
  assert.equal(second.wait, 365);
  assert.equal(second.subject.length, 150);
  assert.ok(!("extra" in second));
  assert.equal(cleanEmails([e, { ...ready("b"), wait: "soon" }])![1].wait, 2);
  assert.equal(cleanEmails([blankEmail({ body: "Hi {na" })])![0].body, "Hi {na");
  assert.ok(sameEmails([{ ...e, wait: 7 }], [e])); // the first email's wait means nothing
  assert.ok(!sameEmails([e], [{ ...e, subject: "b" }]));
});

test("a song shows its cover, its name and a Listen button that opens the link", () => {
  const e = { ...ready("S"), song_title: `My <b>"Song"</b>`, song_cover: "https://x.test/c.jpg", song_url: "https://x.test/listen?a=1&b=2" };
  assert.equal(problemWith(e), null);
  const m = renderMail(asMail(e), sender, reader);
  assert.ok(m.html.includes('src="https://x.test/c.jpg"'));
  assert.ok(m.html.includes('href="https://x.test/listen?a=1&amp;b=2"'));
  assert.ok(m.html.includes("Listen"));
  assert.ok(!m.html.includes("<b>"));
  assert.ok(m.text.includes("https://x.test/listen?a=1&b=2"));
  for (const bad of [{ song_url: "" }, { song_title: "" }, { song_url: "javascript:alert(1)" }]) assert.ok(problemWith({ ...e, ...bad }), JSON.stringify(bad));
});

test("the download goes in as its own button, only when it's a web link", () => {
  const e = { ...ready("S"), button_label: "Merch", button_url: "https://x.test/shop" };
  const m = renderMail(asMail(e, "https://x.test/song.zip"), sender, reader);
  for (const part of [m.html, m.text]) for (const want of ["https://x.test/song.zip", "https://x.test/shop"]) assert.ok(part.includes(want), want);
  assert.ok(!renderMail(asMail(e, "javascript:alert(1)"), sender, reader).html.includes("javascript:"));
});

test("an email with no song or download is drawn as it always was", () => {
  const plain = { subject: "S", body: "Hi {name}, words.", buttonLabel: "Go", buttonUrl: "https://x.test" };
  assert.deepEqual(renderMail({ ...plain, songTitle: "", songCover: "", songUrl: "", giftUrl: "" }, sender, reader), renderMail(plain, sender, reader));
  assert.equal(whatsWrong({ ...plain, songTitle: "" }), null);
});

test("the download is found in any form, however deep, and must be a web link", () => {
  const form = (gift: unknown) => block("form", { gift });
  assert.equal(giftIn([{ blocks: [form("")] }, { blocks: [block("columns", {}, [[], [form(" https://x.test/a.zip ")]])] }]), "https://x.test/a.zip");
  assert.equal(giftIn([{ blocks: [form("a.zip"), form(undefined)] }]), "");
  assert.equal(giftIn([]), "");
});
