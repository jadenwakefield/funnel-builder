const zone = { timeZone: "Australia/Sydney" } as const;
const day = new Intl.DateTimeFormat("en-AU", { ...zone, day: "numeric", month: "short", year: "numeric" });
const short = new Intl.DateTimeFormat("en-AU", { ...zone, day: "numeric", month: "short" });
const time = new Intl.DateTimeFormat("en-AU", { ...zone, hour: "numeric", minute: "2-digit" });

export const dayOf = (iso: string) => day.format(new Date(iso));

// Today shows the time, this year the day, before that the year too.
export function ago(iso: string, now = new Date()): string {
  const then = new Date(iso);
  if (day.format(then) === day.format(now)) return time.format(then);
  return day.format(then).slice(-4) === day.format(now).slice(-4) ? short.format(then) : day.format(then);
}

export const full = (iso: string) => `${ago(iso) === time.format(new Date(iso)) ? "Today" : ago(iso)}, ${time.format(new Date(iso))}`;
