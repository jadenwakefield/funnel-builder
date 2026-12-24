// Tour dates: the pure parts. Dates are plain days ("2027-03-14"): a show is
// on that day wherever the fan is, so no time zones are involved.

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type ShowDay = { day: string; month: string; weekday: string; year: number };

export function showDay(date: string): ShowDay | null {
  const m = DAY.exec(date.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null; // 31 February
  return { day: String(d), month: MONTHS[mo - 1], weekday: DAYS[t.getUTCDay()], year: y };
}

// Today where the fan is, as a plain day.
export function today(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Shows still to come, soonest first. now = 0 (not known yet) keeps them all.
// A show stays up on its own day, and one with no date yet goes last.
export function upcoming<T extends { date: string }>(shows: T[], now: number): T[] {
  const from = now ? today(now) : "";
  return shows
    .filter((s) => !showDay(s.date) || s.date.trim() >= from)
    .sort((a, b) => (showDay(a.date) ? a.date.trim() : "9999").localeCompare(showDay(b.date) ? b.date.trim() : "9999"));
}
