import type { EmailWords } from "./store";

// Who an email goes to, in the app's words. Pure.

export type Reader = { id: string; name: string | null; email: string; code: string | null; country: string | null; city: string }; // city: its key
export type To = Pick<EmailWords, "city" | "who" | "countries" | "fans">;
export const EVERYONE: To = { city: "", who: null, countries: [], fans: [] };
export type Mode = "all" | "some" | "people";
export const num = (n: number) => n.toLocaleString("en-AU");
export const title = (key: string) => key.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
export const called = (f: Pick<Reader, "name" | "email">) => f.name || f.email.split("@")[0];

export const modeOf = (to: To): Mode => (to.fans.length ? "people" : to.city || to.who || to.countries.length ? "some" : "all");

// In words, for the button and the last question.
export function sayTo(to: To, readers: Reader[], count: number): string {
  const n = `${num(count)} ${count === 1 ? "fan" : "fans"}`;
  if (to.fans.length) {
    const who = readers.filter((r) => to.fans.includes(r.id));
    return who.length === 1 ? called(who[0]) : n;
  }
  if (to.city) return `${n} in ${title(to.city)}`;
  if (to.countries.length === 1) return `${n} in ${readers.find((r) => r.code === to.countries[0])?.country ?? "one country"}`;
  return modeOf(to) === "all" ? `all ${n}` : n;
}
