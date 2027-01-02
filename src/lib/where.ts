import { cityFrom } from "./room/cities.ts";
import { countries, isCountry, readMobile } from "./phone.ts";

// Which country a fan is in. The form asks for a country, not a city, so this is
// how the list, the emails and the map talk about places. From what they picked;
// else their mobile's own code; else a town we know, or a country typed in the
// city box. Never a guess: null when nobody has said. Pure, server side only
// (it carries every country's phone rules).

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
let named: Map<string, string> | null = null;

export function countryOfFan(f: { country?: string | null; phone?: string | null; city?: string | null }): string | null {
  if (f.country && isCountry(f.country)) return f.country;
  if (f.phone?.startsWith("+")) {
    const m = readMobile(f.phone, "");
    if (m) return m.country;
  }
  if (!f.city) return null;
  const town = cityFrom(f.city);
  if (town) return town.country;
  named ??= new Map(countries().map((c) => [plain(c.name), c.id]));
  return named.get(plain(f.city.split(",").at(-1)!)) ?? null;
}

// Where everyone on a list is, as far as anyone has said: how many in each
// country, in each town we know, and how many haven't said at all.
export type ListPlaces = { lands: Record<string, number>; towns: Record<string, number>; unknown: number };
export function placesOf(fans: readonly { code: string | null; city: string | null; unsubscribedAt: string | null }[]): ListPlaces {
  const out: ListPlaces = { lands: {}, towns: {}, unknown: 0 };
  for (const f of fans) {
    if (f.unsubscribedAt) continue;
    const town = f.city ? cityFrom(f.city, f.code) : null;
    if (town) out.towns[town.id] = (out.towns[town.id] ?? 0) + 1;
    if (f.code) out.lands[f.code] = (out.lands[f.code] ?? 0) + 1;
    else out.unknown++;
  }
  return out;
}
