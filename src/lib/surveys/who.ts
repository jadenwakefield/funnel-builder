import { choices, isId, ready, type Answer, type Question } from "./survey.ts";

// Which fans an email is for, by what they said in a survey (migration 0018).
// null = everyone. Pure: the builder, the server and the checks share it. The
// database's email_fits() follows the same rules.

export type Who = {
  survey: string;
  q: string; // the question's id
  any: string[]; // fans who gave one of these answers
  rest: boolean; // and fans who haven't answered it
};

// A survey as the pickers need it: its name and the questions with a list of answers.
export type Asked = { id: string; title: string; questions: { id: string; text: string; options: string[] }[] };

export const asked = (s: { id: string; title: string; questions: Question[] }): Asked => ({
  id: s.id,
  title: s.title,
  questions: ready(s.questions).filter((q) => choices(q).length).map((q) => ({ id: q.id, text: q.text, options: choices(q) })),
});

export function cleanWho(input: unknown): Who | null {
  if (!input || typeof input !== "object") return null;
  const w = input as Record<string, unknown>;
  if (!isId(w.survey) || !isId(w.q)) return null;
  const any = Array.isArray(w.any) ? [...new Set(w.any.filter((v): v is string => typeof v === "string" && !!v).map((v) => v.slice(0, 100)))].slice(0, 20) : [];
  return { survey: w.survey.toLowerCase(), q: w.q.toLowerCase(), any, rest: w.rest === true };
}

// `answers`: what this fan said in that survey, or null if they haven't done it.
export function fits(who: Who | null, answers: Answer[] | null): boolean {
  if (!who) return true;
  const said = answers?.find((a) => a.id === who.q)?.a;
  return said ? said.some((v) => who.any.includes(v)) : who.rest;
}

// Could one fan get both of these emails? A question they haven't got in common
// can't rule anybody out.
export function meets(a: Who | null, b: Who | null): boolean {
  if (!a || !b || a.survey !== b.survey || a.q !== b.q) return true;
  return (a.rest && b.rest) || a.any.some((v) => b.any.includes(v));
}

// What's wrong with it, in plain words, or null.
export function whoProblem(who: Who | null, surveys: Asked[]): string | null {
  if (!who) return null;
  const q = surveys.find((s) => s.id === who.survey)?.questions.find((x) => x.id === who.q);
  if (!q) return "Pick who gets it again. The survey question it used is gone.";
  if (!who.any.length && !who.rest) return "Pick at least one answer under \"Who gets it\".";
  const gone = who.any.find((v) => !q.options.includes(v));
  return gone ? `Pick who gets it again. "${gone}" isn't one of the answers any more.` : null;
}

// "I make music, Both or no answer yet". Yes and No mean nothing by themselves,
// so they come with their question: 'Yes to "Want a spot?"'.
const bare = (answers: string[]) => answers.some((a) => /^(yes|no)$/i.test(a));
export const sayAnswer = (answer: string, question: string) => (bare([answer]) ? `"${answer}" to "${question}"` : `"${answer}"`);

export function sayWho(who: Who, surveys: Asked[] = []): string {
  const list = [...who.any, ...(who.rest ? ["no answer yet"] : [])];
  const said = list.length < 2 ? (list[0] ?? "nobody") : `${list.slice(0, -1).join(", ")} or ${list.at(-1)}`;
  const q = bare(who.any) && surveys.find((s) => s.id === who.survey)?.questions.find((x) => x.id === who.q);
  return q ? `${said} to "${q.text}"` : said;
}
