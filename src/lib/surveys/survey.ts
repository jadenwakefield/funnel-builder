// A fan survey: a few questions an artist emails to their fans (migration 0016).
// Pure: the builder, the fan's page, the server and the checks share it.

export type Kind = "one" | "many" | "yesno" | "text" | "city" | "birthday";
export type Question = {
  id: string;
  kind: Kind;
  text: string;
  help: string;
  options: string[]; // for "one" and "many"
  must: boolean; // they can't skip it
};
export type Survey = {
  title: string;
  intro: string;
  questions: Question[];
  thanks: string;
  link_label: string;
  link_url: string;
  purpose?: "survey" | "application"; // an application: the artist says yes or no to each
  price?: string; // an application's starting price, shown first
};
// What a fan said, with each question as they read it.
export type Answer = { id: string; q: string; a: string[] };
export type Sent = { ok: true } | { ok: false; error: string };

export const KINDS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "one", label: "Pick one", hint: "They choose one answer from your list." },
  { kind: "many", label: "Pick any", hint: "They can choose more than one answer." },
  { kind: "yesno", label: "Yes or no", hint: "" },
  { kind: "text", label: "In their own words", hint: "They type an answer." },
  { kind: "city", label: "Their city", hint: "Also saved to your fan list, so you can email the fans in one city." },
  { kind: "birthday", label: "Their birthday", hint: "The day and month only, not the year." },
];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LONGEST = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MOST_QUESTIONS = 50;
export const MOST_OPTIONS = 30;
export const LONGEST_ANSWER = 2000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const isWeb = (u: string) => /^https?:\/\/[^\s"'<>]+$/i.test(u);
export const hasOptions = (kind: Kind) => kind === "one" || kind === "many";

export const blankQuestion = (more: Partial<Question> = {}): Question => ({ id: crypto.randomUUID(), kind: "one", text: "", help: "", options: ["", ""], must: false, ...more });

// Only what we know, in the sizes the database takes. Kept as typed, so a
// half-finished question is never lost; ready() leaves it out for fans.
export function cleanQuestions(input: unknown): Question[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: Question[] = [];
  for (const raw of input.slice(0, MOST_QUESTIONS)) {
    if (!raw || typeof raw !== "object") continue;
    const q = raw as Record<string, unknown>;
    if (!isId(q.id) || seen.has(q.id) || !KINDS.some((k) => k.kind === q.kind)) continue;
    seen.add(q.id);
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    out.push({
      id: q.id,
      kind: q.kind as Kind,
      text: text(q.text, 200),
      help: text(q.help, 300),
      options: Array.isArray(q.options) ? q.options.slice(0, MOST_OPTIONS).map((o) => text(o, 100)) : [],
      must: q.must === true,
    });
  }
  return out;
}

export function choices(q: Question): string[] {
  if (q.kind === "yesno") return ["Yes", "No"];
  return hasOptions(q.kind) ? [...new Set(q.options.map((o) => o.trim()).filter(Boolean))] : [];
}

export function problemWith(q: Question): string | null {
  if (!q.text.trim()) return "Write the question.";
  if (hasOptions(q.kind)) {
    const typed = q.options.map((o) => o.trim()).filter(Boolean);
    if (typed.length < 2) return "Add at least two answers to choose from.";
    if (new Set(typed).size < typed.length) return "Two of the answers are the same.";
  }
  return null;
}

// Why a survey can't be emailed yet, or null.
export function whatsWrong(s: Survey): string | null {
  if (!s.title.trim()) return "Give your survey a name first.";
  if (s.purpose === "application" && !s.price?.trim()) return "Add your starting price first, so nobody applies without knowing it.";
  if (!s.questions.length) return "Add a question first.";
  const at = s.questions.findIndex((q) => problemWith(q));
  if (at >= 0) return `Question ${at + 1}: ${problemWith(s.questions[at])}`;
  const label = !!s.link_label.trim();
  const url = s.link_url.trim();
  if (label && !isWeb(url)) return "Your thank-you link needs a full address, like https://example.com.";
  if (!label && url) return "Give your thank-you link some words, or take its address out.";
  return null;
}

// The questions as fans get them: finished ones only, tidied.
export const ready = (questions: Question[]): Question[] =>
  questions.filter((q) => !problemWith(q)).map((q) => ({ ...q, text: q.text.trim(), help: q.help.trim(), options: choices(q) }));

// "14 March", or null if there's no such day.
export function birthday(v: string): string | null {
  const m = /^(\d{1,2}) ([A-Z][a-z]+)$/.exec(v.trim());
  const month = m ? MONTHS.indexOf(m[2]) : -1;
  const day = Number(m?.[1]);
  return month >= 0 && day >= 1 && day <= LONGEST[month] ? `${day} ${MONTHS[month]}` : null;
}

// A single pick-one question on a page shows as buttons, and one press answers it.
export const oneTap = (s: Pick<Survey, "questions" | "purpose">): Question | null => {
  const [q] = s.questions;
  return s.purpose !== "application" && s.questions.length === 1 && (q.kind === "one" || q.kind === "yesno") && choices(q).length <= 4 ? q : null;
};

export const MUST = "This one needs an answer.";
const CHANGED = "This survey changed while you were answering. Refresh the page and try again.";

// Is this a real answer to this question? Gives the answer to keep ([] = skipped).
export function checkAnswer(q: Question, given: unknown): { a: string[] } | { error: string } {
  const list = (Array.isArray(given) ? given : [given]).filter((v): v is string => typeof v === "string").map((v) => v.replace(/\r\n?/g, "\n").trim()).filter(Boolean);
  if (!list.length) return q.must ? { error: MUST } : { a: [] };
  const offered = choices(q);
  if (offered.length) {
    const picked = offered.filter((o) => list.includes(o)); // in the artist's order
    if (list.some((v) => !offered.includes(v)) || (q.kind !== "many" && picked.length > 1)) return { error: CHANGED };
    return { a: picked };
  }
  if (q.kind === "birthday") {
    const day = birthday(list[0]);
    return day ? { a: [day] } : { error: "Pick a day and a month, or leave both empty." };
  }
  if (q.kind === "city") return { a: [list[0].replace(/\s+/g, " ").slice(0, 80)] };
  return { a: [list[0].slice(0, LONGEST_ANSWER)] };
}

// Everything a fan sent, checked again on the server against the survey as it is
// now. The page sends every question it showed, with [] for a skipped one.
export function checkAnswers(questions: Question[], given: unknown): { answers: Answer[]; city: string } | { error: string } {
  if (!given || typeof given !== "object") return { error: CHANGED };
  const all = given as Record<string, unknown>;
  const asked = ready(questions);
  if (Object.keys(all).some((id) => !asked.some((q) => q.id === id))) return { error: CHANGED };
  const answers: Answer[] = [];
  let city = "";
  for (const q of asked) {
    const r = checkAnswer(q, all[q.id]);
    if ("error" in r) return { error: r.error === MUST && !(q.id in all) ? CHANGED : r.error };
    if (r.a.length) answers.push({ id: q.id, q: q.text, a: r.a });
    if (q.kind === "city" && r.a.length) city ||= r.a[0];
  }
  return answers.length ? { answers, city } : { error: "Answer at least one question first." };
}

export function cleanAnswers(input: unknown): Answer[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((r) => (r && typeof r === "object" && typeof r.id === "string" && typeof r.q === "string" && Array.isArray(r.a) ? [{ id: r.id, q: r.q, a: r.a.filter((v: unknown) => typeof v === "string") }] : []));
}

export type Tally = {
  id: string;
  text: string;
  kind: Kind | null; // null: a question the artist has since taken out
  answered: number;
  counts: { option: string; fans: number; gone: boolean }[]; // for questions with a list
  words: { fan: string; said: string }[]; // for the rest, in the order given
};

// Everybody's answers, question by question. `fan` names who said it.
export function tally(questions: Question[], rows: { fan: string; answers: Answer[] }[]): Tally[] {
  const now = ready(questions);
  const old = new Map<string, string>();
  for (const r of rows) for (const a of r.answers) if (!now.some((q) => q.id === a.id) && !old.has(a.id)) old.set(a.id, a.q);
  const said = (id: string) => rows.flatMap((r) => r.answers.filter((a) => a.id === id && a.a.length).map((a) => ({ fan: r.fan, a: a.a })));
  const words = (got: { fan: string; a: string[] }[]) => got.map((g) => ({ fan: g.fan, said: g.a.join(", ") }));
  return [
    ...now.map((q): Tally => {
      const got = said(q.id);
      const offered = choices(q);
      const base = { id: q.id, text: q.text, kind: q.kind, answered: got.length };
      if (!offered.length) return { ...base, counts: [], words: words(got) };
      const gone = [...new Set(got.flatMap((g) => g.a))].filter((v) => !offered.includes(v));
      const count = (option: string) => got.filter((g) => g.a.includes(option)).length;
      return { ...base, words: [], counts: [...offered.map((option) => ({ option, fans: count(option), gone: false })), ...gone.map((option) => ({ option, fans: count(option), gone: true }))] };
    }),
    ...[...old].map(([id, text]): Tally => {
      const got = said(id);
      return { id, text, kind: null, answered: got.length, counts: [], words: words(got) };
    }),
  ];
}

// ---------- links in emails ------------------------------------------------------

export const surveyUrl = (base: string, id: string) => `${base}/s/${id}`;

// Puts who it's for on every link to one of our surveys or listening parties: "m=<the email's id>"
// for a fan, or "test=1" in a test the artist sends themselves. Any other link
// is left alone, and an id somebody pasted in by mistake is replaced.
export function markSurveyLinks(text: string, base: string, mark: string): string {
  const at = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(${at}/[se]/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?![\\w/-])(?:\\?[\\w=&-]*)?`, "gi"), (_, link: string) => `${link}?${mark}`);
}

// ---------- a ready-made start ----------------------------------------------------

// True for any artist. Easy ones first, so people get going.
export const starter = (): Survey => ({
  title: "Tell me about you",
  intro: "I'd love to know who's listening. It takes about a minute.",
  questions: [
    blankQuestion({ kind: "text", text: "What's a song or artist you've been listening to lately?", options: [] }),
    blankQuestion({ kind: "one", text: "Are you a music lover, or do you make music too?", options: ["I love listening", "I make music", "Both"] }),
    blankQuestion({ kind: "one", text: "How many live shows have you been to in the last 12 months?", options: ["None", "1 or 2", "3 to 5", "6 to 10", "More than 10"] }),
    blankQuestion({ kind: "city", text: "Which city are you in?", options: [] }),
    blankQuestion({ kind: "yesno", text: "Want me to save you a spot if I play near you?", options: [] }),
    blankQuestion({ kind: "birthday", text: "When's your birthday?", options: [] }),
  ],
  thanks: "Thank you. It's good to know who's listening.",
  link_label: "",
  link_url: "",
});
export const blankSurvey = (): Survey => ({ title: "", intro: "", questions: [blankQuestion()], thanks: "Thank you.", link_label: "", link_url: "" });

// Applying for something only the artist can make. Five questions, and the price
// is said first. No prices in here: only the artist knows theirs.
export type Applying = "song" | "show";
export const application = (kind: Applying): Survey => {
  const words = (text: string, more: Partial<Question> = {}) => blankQuestion({ kind: "text", text, options: [], ...more });
  const budget = blankQuestion({ text: "What's your budget?", options: ["The starting price", "Up to double that", "More than that"], must: true });
  const both = { purpose: "application" as const, price: "", link_label: "", link_url: "", thanks: "Thank you. I read every one of these myself, and I'll email you either way." };
  return kind === "song"
    ? {
        ...both,
        title: "Get a song made for you",
        intro: "Tell me who it's for and what you'd want it to say. If I think I can do it justice, I'll send you a link to talk it through.",
        questions: [
          words("Who is the song for, and what's the occasion?", { must: true }),
          words("What do you want it to say?", { must: true }),
          words("Which of my songs is closest to how it should feel?"),
          words("When would you need it by?"),
          budget,
        ],
      }
    : {
        ...both,
        title: "Book me for a private show",
        intro: "Tell me about the night. If it's a fit, I'll send you a link to talk it through.",
        questions: [
          words("What's the occasion?", { must: true }),
          words("Where would it be?", { help: "The city, and whether it's a home, a venue or somewhere outside.", must: true }),
          words("What date do you have in mind?", { must: true }),
          blankQuestion({ text: "How many people will be there?", options: ["Under 20", "20 to 50", "51 to 100", "More than 100"] }),
          budget,
        ],
      };
};

// The answer to an application, ready to change.
export type Reply = { subject: string; body: string; button_label: string; button_url: string };
export const reply = (yes: boolean, title: string, artist: string): Reply => {
  const by = artist ? `\n\n${artist}` : "";
  return yes
    ? { subject: "It's a yes", body: `Hi {name},\n\nI read what you sent me for "${title}", and I'd love to do it.\n\nPick a time below and we'll talk it through.${by}`, button_label: "Pick a time", button_url: "" }
    : { subject: "About your application", body: `Hi {name},\n\nThank you for telling me about it. I read all of it.\n\nI can't take this one on, and I'd rather tell you now than leave you waiting. It means a lot that you asked.${by}`, button_label: "", button_url: "" };
};

// The email that takes fans to a survey, ready to change.
export function surveyEmail(s: Survey, url: string, artist: string) {
  const n = ready(s.questions).length;
  if (s.purpose === "application") {
    return {
      subject: s.title.trim(),
      body: `Hi {name},\n\n${s.intro.trim() || "I'm taking applications for this one."}\n\n${s.price?.trim()}\n\nThere ${n === 1 ? "is one quick question" : `are ${n} quick questions`}, and I read every answer myself.${artist ? `\n\n${artist}` : ""}`,
      button_label: "Apply",
      button_url: url,
    };
  }
  return {
    subject: "Can I ask you something?",
    body: `Hi {name},\n\nI'd love to know a bit more about you, so I put together ${n === 1 ? "one quick question" : `${n} quick questions`}.\n\nIt takes about a minute.${artist ? `\n\n${artist}` : ""}`,
    button_label: n === 1 ? "Answer the question" : "Answer the questions",
    button_url: url,
  };
}
