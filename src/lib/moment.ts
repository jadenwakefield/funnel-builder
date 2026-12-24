// Dates with a time, picked in a date box ("2027-03-01T00:00"). They're saved
// with the artist's own offset on the end ("2027-03-01T00:00+11:00"), so the
// one value can be read two ways:
//   same   that exact moment, everywhere (a sale ends, a video premieres)
//   fan    that time on the fan's own clock (songs come out at midnight in
//          each country)
// Older values have no offset and were always read on the fan's clock.

const pad = (n: number) => String(n).padStart(2, "0");

export function withOffset(local: string): string {
  const t = new Date(local);
  if (Number.isNaN(t.getTime())) return "";
  const m = -t.getTimezoneOffset();
  const a = Math.abs(m);
  return `${toInput(local)}${m < 0 ? "-" : "+"}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

// What the date box shows: the time as the artist picked it.
export const toInput = (saved: string) => saved.slice(0, 16);

export function momentOf(saved: string, clock: "same" | "fan"): number | null {
  const t = Date.parse(clock === "fan" ? toInput(saved) : saved);
  return Number.isFinite(t) ? t : null;
}
