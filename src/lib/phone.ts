// Mobile numbers with a country. The page and the server both use this, so they
// always agree. It carries every country's rules (about 100 KB before it's
// squeezed), so the page only loads it when a form asks for a mobile.
import { AsYouType, getCountries, getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/mobile";

export type Mobile = { phone: string; country: string };

// "00 61…" is how many people write "+61…".
const plus = (typed: string) => typed.trim().replace(/^\(?00/, "+");
export const isCountry = (c: string) => isSupportedCountry(c);
const known = (c: string): CountryCode | undefined => (isSupportedCountry(c) ? c : undefined);

// "0400 123 456" in Australia → +61400123456. A number that starts with + keeps
// its own code, whatever the drop-down says. "" for empty, null for a number that
// can't be a mobile there.
export function readMobile(typed: string, country: string): Mobile | "" | null {
  let t = plus(typed);
  if (!t) return "";
  if (!/^[+\d\s().\-\u2010-\u2015\u00a0]+$/.test(t)) return null;
  const picked = known(country);
  // Mexico dropped the extra 1 (and 044, 045) for mobiles in 2019, but phones still fill it in.
  const digits = t.replace(/\D/g, "");
  if (t.startsWith("+") && /^521\d{10}$/.test(digits)) t = `+52${digits.slice(3)}`;
  else if (picked === "MX" && !t.startsWith("+")) t = digits.replace(/^(1|044|045)(?=\d{10}$)/, "");
  const n = parsePhoneNumberFromString(t, { defaultCountry: picked, extract: false });
  if (!n?.isValid()) return null;
  // Some countries share a code (US and Canada, UK and Guernsey): then keep the one they picked.
  const same = picked && getCountryCallingCode(picked) === n.countryCallingCode;
  const where = same ? picked : n.country;
  return where ? { phone: n.number, country: where } : null;
}

// The country of a number being typed, once its code says. Null for one without a +.
export function countryOf(typed: string, now: string): string | null {
  const t = plus(typed);
  if (!t.startsWith("+")) return null;
  const a = new AsYouType();
  a.input(t);
  const code = a.getCallingCode();
  if (!code) return null;
  const current = known(now);
  if (current && getCountryCallingCode(current) === code) return current;
  return a.getCountry() ?? (code === "1" ? "US" : (getCountries().find((c) => getCountryCallingCode(c) === code) ?? null));
}

// What people call a place when it isn't the official name.
const ALSO: Record<string, string> = { US: "usa america", GB: "uk england scotland wales britain", AE: "uae dubai", TR: "turkey", KR: "korea", CZ: "czech republic", NL: "holland", MM: "burma", CI: "ivory coast" };
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export type Country = { id: string; name: string; code: string; find: string };
export function countries(): Country[] {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  return getCountries()
    .map((id) => {
      const name = names.of(id) ?? id;
      return { id: id as string, name, code: `+${getCountryCallingCode(id)}`, find: `${plain(name)} ${ALSO[id] ?? ""}` };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// "AU" → 🇦🇺. Drawn by the fan's own device, so there's nothing to download. Windows shows the two letters.
export const flag = (id: string) => id.replace(/[A-Z]/g, (l) => String.fromCodePoint(0x1f1a5 + l.charCodeAt(0)));

// Shown above the full list, so most fans never scroll: where they are now, then these.
const FIRST = ["US", "AU", "GB", "CA"];
export const common = (all: Country[], now: string): Country[] =>
  [now, ...FIRST.filter((id) => id !== now)].flatMap((id) => all.find((c) => c.id === id) ?? []);

// By name, by code ("61" or "+61"), or by its two letters. The best match first.
export function search(all: Country[], typed: string): Country[] {
  const q = plain(typed.trim());
  if (!q) return all;
  const digits = q.replace(/^\+|^00/, "");
  if (/^\d+$/.test(digits)) return all.filter((c) => c.code.startsWith(`+${digits}`)).sort((a, b) => a.code.length - b.code.length);
  const rank = (c: Country) => (c.id.toLowerCase() === q ? 0 : c.find.startsWith(q) ? 1 : c.find.includes(` ${q}`) ? 2 : c.find.includes(q) ? 3 : 9);
  return all.filter((c) => rank(c) < 9).sort((a, b) => rank(a) - rank(b));
}
