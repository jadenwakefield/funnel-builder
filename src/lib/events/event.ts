// Listening parties (docs/FAN-PATHS.md). Pure: the builder, the fan's page, the
// server and the checks share it. The stream itself is the artist's own YouTube,
// Zoom or similar; we only send people there.

export type PartyMail = "saved" | "day" | "hour" | "replay";
export type MailWords = { subject: string; body: string; button_label: string };

export type Party = {
  title: string;
  about: string;
  starts_at: string | null; // a moment, e.g. "2027-03-04T08:00:00Z"
  zone: string; // where the artist is, so emails can say the time there
  minutes: number;
  watch_url: string;
  replay_url: string;
  emails: Partial<Record<PartyMail, MailWords>>; // only the ones the artist changed
};

export const MAILS: { mail: PartyMail; name: string; when: string }[] = [
  { mail: "saved", name: "Spot saved", when: "As soon as they save a spot" },
  { mail: "day", name: "The day before", when: "24 hours before it starts" },
  { mail: "hour", name: "An hour before", when: "1 hour before it starts" },
  { mail: "replay", name: "The replay", when: "When you press Send. Only to people who saved a spot and missed it" },
];

export const DEFAULTS: Record<PartyMail, MailWords> = {
  saved: {
    subject: "You're in: {party}",
    body: "Hi {name},\n\nYour spot is saved for {party}. It's on {when}.\n\nI'll remind you the day before, and again an hour before, so you don't have to remember.",
    button_label: "See the details",
  },
  day: {
    subject: "{party} is nearly here",
    body: "Hi {name},\n\nA quick reminder that {party} is on {when}.\n\nBring headphones if you've got them. The button below is how you get in.",
    button_label: "See the details",
  },
  hour: {
    subject: "Starting soon: {party}",
    body: "Hi {name},\n\nWe start in about an hour. Press the button below when it's time, and I'll see you in there.",
    button_label: "Join in",
  },
  replay: {
    subject: "You missed it, so here's the replay",
    body: "Hi {name},\n\nSorry you couldn't make it to {party}. I recorded it for you, so you can watch it whenever you like.",
    button_label: "Watch the replay",
  },
};

export const blankParty = (zone = "Australia/Sydney"): Party => ({ title: "", about: "", starts_at: null, zone, minutes: 60, watch_url: "", replay_url: "", emails: {} });

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const web = (v: unknown) => (/^https?:\/\//i.test(text(v, 2000).trim()) ? text(v, 2000).trim() : "");

export function goodZone(v: unknown): string {
  try {
    new Intl.DateTimeFormat("en-AU", { timeZone: String(v) });
    return typeof v === "string" && v.length <= 60 ? v : "Australia/Sydney";
  } catch {
    return "Australia/Sydney";
  }
}

export function cleanParty(input: unknown): Party {
  const p = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const at = Date.parse(text(p.starts_at, 40));
  const given = (p.emails && typeof p.emails === "object" ? p.emails : {}) as Record<string, unknown>;
  const emails: Party["emails"] = {};
  for (const { mail } of MAILS) {
    const m = given[mail] as Partial<MailWords> | undefined;
    if (!m || typeof m !== "object") continue;
    const words = { subject: text(m.subject, 150), body: text(m.body, 20000), button_label: text(m.button_label, 40) };
    if (JSON.stringify(words) !== JSON.stringify(DEFAULTS[mail])) emails[mail] = words;
  }
  return {
    title: text(p.title, 100),
    about: text(p.about, 1000),
    starts_at: Number.isFinite(at) ? new Date(at).toISOString() : null,
    zone: goodZone(p.zone),
    minutes: Math.min(600, Math.max(10, Math.round(Number(p.minutes)) || 60)),
    watch_url: web(p.watch_url),
    replay_url: web(p.replay_url),
    emails,
  };
}

// What still has to be done, in plain words.
export function partyProblems(p: Party, now = Date.now()): string[] {
  const out: string[] = [];
  if (!p.title.trim()) out.push("Give it a name.");
  if (!p.starts_at) out.push("Pick the day and time.");
  if (!p.watch_url && !(p.starts_at && stage(p, now) === "over")) out.push("Add the link where fans watch it.");
  for (const { mail, name } of MAILS) {
    const m = p.emails[mail];
    if (m && (!m.subject.trim() || !m.body.trim())) out.push(`The "${name}" email needs a subject and some words.`);
    const odd = m && `${m.subject} ${m.body}`.match(/\{(?!(?:name|party|when)\})[^{}\n]{1,30}\}/i);
    if (odd) out.push(`In the "${name}" email, fans would see "${odd[0]}" as it is.`);
  }
  return out;
}

// Doors open 10 minutes early, and it can run half an hour over. The same times
// are in event_watch() and event_save() in the database.
const MIN = 60_000;
export function stage(p: { starts_at: string | null; minutes: number }, now: number): "soon" | "on" | "over" {
  const at = p.starts_at ? Date.parse(p.starts_at) : NaN;
  if (!Number.isFinite(at) || now < at - 10 * MIN) return "soon";
  return now < at + (p.minutes + 30) * MIN ? "on" : "over";
}
export const canSave = (p: { starts_at: string | null; minutes: number }, now: number) => !!p.starts_at && now <= Date.parse(p.starts_at) + p.minutes * MIN;

// "Thursday 4 March at 7:00 pm (Sydney time)". Fans read it in their inbox, where
// their own time zone isn't known, so it says whose time it is.
export function sayWhen(startsAt: string, zone: string): string {
  const d = new Date(startsAt);
  const day = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: zone }).format(d).replace(",", "");
  const time = new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(d).replace(/\s/g, " ");
  return `${day} at ${time} (${zone.split("/").at(-1)!.replace(/_/g, " ")} time)`;
}

export const partyUrl = (base: string, id: string) => `${base}/e/${id}`;

export function partyMail(p: Party, mail: PartyMail): MailWords {
  const m = p.emails[mail] ?? DEFAULTS[mail];
  const when = p.starts_at ? sayWhen(p.starts_at, p.zone) : "soon";
  const fill = (s: string) => s.replace(/\{party\}/gi, () => p.title.trim() || "the listening party").replace(/\{when\}/gi, () => when);
  return { subject: fill(m.subject).slice(0, 150), body: fill(m.body), button_label: m.button_label.trim() || DEFAULTS[mail].button_label };
}

// ---------- into the fan's calendar ------------------------------------------------

const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, "");

export function googleCalendar(p: { title: string; about: string; starts_at: string; minutes: number }, url: string): string {
  const at = Date.parse(p.starts_at);
  const q = new URLSearchParams({ action: "TEMPLATE", text: p.title, dates: `${stamp(at)}/${stamp(at + p.minutes * MIN)}`, details: `${p.about}\n\n${url}`.trim(), location: url });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export function calendarFile(p: { title: string; about: string; starts_at: string; minutes: number }, id: string, url: string): string {
  const at = Date.parse(p.starts_at);
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Funnel Builder//Listening party//EN", "BEGIN:VEVENT",
    `UID:${id}`, `DTSTAMP:${stamp(at)}`, `DTSTART:${stamp(at)}`, `DTEND:${stamp(at + p.minutes * MIN)}`,
    `SUMMARY:${esc(p.title)}`, `DESCRIPTION:${esc(`${p.about}\n\n${url}`.trim())}`, `URL:${url}`, "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}
