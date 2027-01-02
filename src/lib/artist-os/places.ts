// Where Artist OS can open the builder, by name (/funnels?to=inbox over there).
// Only these words come across, never an address.
export const PLACES: Record<string, string> = {
  pages: "/",
  fans: "/fans",
  upload: "/fans/upload",
  inbox: "/inbox",
  emails: "/emails",
  sequences: "/emails/sequences",
  stats: "/analytics",
  offers: "/offers",
  surveys: "/surveys",
  parties: "/parties",
  unlocks: "/unlocks",
  "side-stage": "/side-stage",
  settings: "/settings",
  new: "/new",
};

// A row of Artist OS's menu that's really a page here (Side Stage): its address, or null.
export const pageHere = (href: string | undefined): string | null => {
  const to = /^\/funnels\?to=([\w-]+)$/.exec(href ?? "")?.[1];
  return to && Object.hasOwn(PLACES, to) ? PLACES[to] : null;
};

export const placeFor = (to: string): string => (Object.hasOwn(PLACES, to) ? PLACES[to] : "/");
// The word for a page here, so Artist OS can send them back to it.
export const wordFor = (path: string): string => Object.keys(PLACES).find((k) => PLACES[k] === path) ?? "pages";
