import assert from "node:assert/strict";
import test from "node:test";
import { toCsv } from "../csv.ts";
import { renderMail } from "../mail/render.ts";
import { birthday, blankQuestion, blankSurvey, checkAnswers, cleanQuestions, markSurveyLinks, MUST, oneTap, problemWith, ready, starter, surveyEmail, surveyUrl, tally, whatsWrong, type Question } from "../surveys/survey.ts";

const q = (more: Partial<Question>) => blankQuestion({ text: "Q?", ...more });
const one = q({ options: ["Red", "Blue"], must: true });
const many = q({ kind: "many", options: ["A", "B", "C"] });
const yes = q({ kind: "yesno", options: [] });
const words = q({ kind: "text", options: [] });
const city = q({ kind: "city", options: [] });
const born = q({ kind: "birthday", options: [] });
const all = [one, many, yes, words, city, born];
const given = (more: Record<string, unknown> = {}) => ({ ...Object.fromEntries(all.map((x) => [x.id, []])), [one.id]: ["Red"], ...more });

test("the ready-made survey can be emailed as it is", () => {
  const s = starter();
  assert.equal(whatsWrong(s), null);
  assert.deepEqual(cleanQuestions(s.questions), s.questions); // nothing in it is too long to save
  assert.equal(s.questions.length, 6); // the button says six
});

test("a half-written survey says what's missing", () => {
  assert.match(whatsWrong(blankSurvey())!, /name/);
  assert.match(whatsWrong({ ...blankSurvey(), title: "T" })!, /^Question 1: Write/);
  assert.match(problemWith(q({ options: ["Only one", " "] }))!, /two/);
  assert.match(problemWith(q({ options: ["Same", "Same "] }))!, /same/);
  assert.match(whatsWrong({ ...starter(), link_label: "Gift" })!, /full address/);
  assert.match(whatsWrong({ ...starter(), link_url: "https://x.test" })!, /words/);
  assert.deepEqual(ready([one, blankQuestion()]).map((x) => x.id), [one.id]); // fans never see an unfinished one
});

test("saving drops junk and keeps what's half typed", () => {
  const half = blankQuestion({ text: "Half " });
  assert.deepEqual(cleanQuestions([half, half, { id: "x" }, null, { ...one, kind: "script" }]), [half]);
  assert.deepEqual(cleanQuestions("no"), []);
  assert.equal(cleanQuestions(Array.from({ length: 80 }, () => blankQuestion())).length, 50);
});

test("answers are checked against the questions", () => {
  const ok = checkAnswers(all, given({ [many.id]: ["C", "A"], [yes.id]: ["Yes"], [words.id]: ["  Hi\r\nthere "], [city.id]: [" Byron   Bay "], [born.id]: ["29 February"] }));
  assert.ok("answers" in ok);
  assert.deepEqual(ok.answers.map((a) => a.a), [["Red"], ["A", "C"], ["Yes"], ["Hi\nthere"], ["Byron Bay"], ["29 February"]]);
  assert.equal(ok.city, "Byron Bay");
  const bad = (more: Record<string, unknown>) => {
    const r = checkAnswers(all, given(more));
    return "error" in r ? r.error : "";
  };
  assert.equal(bad({ [one.id]: [] }), MUST);
  assert.match(bad({ [one.id]: ["Green"] }), /changed/);
  assert.match(bad({ [one.id]: ["Red", "Blue"] }), /changed/);
  assert.match(bad({ [crypto.randomUUID()]: ["x"] }), /changed/);
  assert.match(bad({ [born.id]: ["31 April"] }), /day and a month/);
  assert.match(bad({ [born.id]: ["12 "] }), /day and a month/);
  assert.deepEqual(checkAnswers([words], { [words.id]: [" "] }), { error: "Answer at least one question first." });
  assert.ok("error" in checkAnswers(all, null));
  // A must-answer question added while they were part-way: say so, don't blame them.
  assert.match((checkAnswers([words, one], { [words.id]: ["x"] }) as { error: string }).error, /changed/);
});

test("birthdays are a real day and month", () => {
  assert.equal(birthday("7 March"), "7 March");
  for (const v of ["0 March", "32 March", "30 February", "7 march", "March", "7"]) assert.equal(birthday(v), null, v);
});

test("totals keep old answers and questions that were taken out", () => {
  const gone = crypto.randomUUID();
  const rows = [
    { fan: "Amy", answers: [{ id: one.id, q: "Q?", a: ["Red"] }, { id: gone, q: "Old?", a: ["Yep"] }] },
    { fan: "Ben", answers: [{ id: one.id, q: "Q?", a: ["Green"] }, { id: words.id, q: "Q?", a: ["Hello"] }] },
  ];
  const [first, second, third] = tally([one, words], rows);
  assert.deepEqual(first.counts, [{ option: "Red", fans: 1, gone: false }, { option: "Blue", fans: 0, gone: false }, { option: "Green", fans: 1, gone: true }]);
  assert.deepEqual(second.words, [{ fan: "Ben", said: "Hello" }]);
  assert.deepEqual([third.text, third.kind, third.words], ["Old?", null, [{ fan: "Amy", said: "Yep" }]]);
});

test("only links to our own surveys carry who it's for", () => {
  const base = "https://b.test";
  const url = surveyUrl(base, one.id);
  const mark = (t: string) => markSurveyLinks(t, base, "m=1");
  assert.equal(mark(url), `${url}?m=1`);
  assert.equal(mark(`Go [here](${url}). Or ${url}.`), `Go [here](${url}?m=1). Or ${url}?m=1.`);
  assert.equal(mark(`${url}?m=someone-else`), `${url}?m=1`); // never somebody else's
  assert.equal(mark(`${url}?test=1`), `${url}?m=1`);
  for (const other of [`https://bxtest/s/${one.id}`, `https://evil.test/s/${one.id}`, `${base}/surveys/${one.id}`, `${url}/answers`, `${base}/s/short`, "https://open.spotify.com/x"]) assert.equal(mark(other), other);
});

test("the email it writes has a button to the survey", () => {
  const url = surveyUrl("https://b.test", one.id);
  const e = surveyEmail(starter(), url, "Test Artist");
  const own = (t: string) => markSurveyLinks(t, "https://b.test", "m=abc");
  const mail = renderMail({ subject: e.subject, body: own(e.body), buttonLabel: e.button_label, buttonUrl: own(e.button_url) }, { fromName: "Test Artist", replyTo: "a@x.test" }, { name: "Sam", unsubscribeUrl: "https://b.test/u/1" });
  assert.ok(mail.html.includes(`href="${url}?m=abc"`) && mail.text.includes(`${url}?m=abc`));
  assert.match(e.body, /6 quick questions/);
});

test("a spreadsheet can't be made to run what a fan typed", () => {
  assert.equal(toCsv([["=1+1", 'say "hi"', null, "ok"]]), '\uFEFF"\'=1+1","say ""hi""","","ok"');
});

test("one pick-one question can be answered with one press, and nothing longer can", () => {
  const q = blankQuestion({ text: "What did you think?", options: ["Love it", "Not for me"], must: true });
  assert.equal(oneTap({ questions: [q] })?.id, q.id);
  assert.equal(oneTap({ questions: [blankQuestion({ kind: "yesno", text: "Coming?", options: [] })] })?.kind, "yesno");
  assert.equal(oneTap({ questions: [q, blankQuestion()] }), null, "two questions");
  assert.equal(oneTap({ questions: [] }), null);
  assert.equal(oneTap({ questions: [q], purpose: "application" }), null, "an application is never sent by one press");
  assert.equal(oneTap({ questions: [{ ...q, kind: "many" }] }), null, "pick any needs a send button");
  assert.equal(oneTap({ questions: [{ ...q, options: ["a", "b", "c", "d", "e"] }] }), null, "too many for buttons");
});
