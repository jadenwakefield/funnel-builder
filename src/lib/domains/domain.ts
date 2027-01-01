// An artist's own web address (docs/ADDRESSES.md): what they may type, and the
// checks before their links use it. No Next imports, so the tests run this.
import { builderHosts, domainTarget, isHosting, linksHosts } from "../hosts.ts";

type Env = Record<string, string | undefined>;

// Places where the last two parts are sold as one, like example.com.au.
const TWO_PART = new Set(["com", "net", "org", "co", "id", "asn", "gov", "edu", "ac", "ltd", "plc", "me", "ne", "or", "gen", "geek", "maori", "school"]);

export function mainDomain(host: string): string {
  const parts = host.split(".");
  const two = parts.length > 2 && parts[parts.length - 1].length === 2 && TWO_PART.has(parts[parts.length - 2]);
  return parts.slice(two ? -3 : -2).join(".");
}

// "https://Fans.Example.com/" -> fans.example.com, or why it can't be used. Just
// their domain ("example.com") becomes fans.example.com, so their website stays as it is.
export function readHost(typed: string, env: Env): { host: string } | { problem: string } {
  let host = typed.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  try {
    host = new URL(`https://${host}`).hostname; // letters like é become the form DNS uses
  } catch {
    host = "";
  }
  if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(host) || host.length > 200 || isHosting(host)) return { problem: "That doesn't look like a web address. Try something like yourname.com." };
  const ours = [...builderHosts(env), ...linksHosts(env), domainTarget(env)].filter(Boolean);
  if (ours.some((h) => host === h || host.endsWith(`.${h}`))) return { problem: "That address belongs to somebody else. Use one of your own." };
  const main = mainDomain(host);
  return { host: host === main || host === `www.${main}` ? `fans.${main}` : host };
}

// The one DNS record they add.
export type DnsRecord = { type: "CNAME" | "TXT"; name: string; value: string };
export function recordFor(host: string, code: string, target: string): DnsRecord {
  const main = mainDomain(host);
  return { type: "CNAME", name: host.slice(0, -(main.length + 1)), value: `${code}.${target}` };
}

// ---------- does the record exist? ------------------------------------------------

export type Resolver = { resolveCname: (host: string) => Promise<string[]> };
export type Dns = "right" | "missing" | "elsewhere" | "unsure";

// "unsure" is a lookup that failed: that says nothing about the record.
export async function dnsOf(host: string, code: string, target: string, resolver: Resolver): Promise<Dns> {
  try {
    const found = (await resolver.resolveCname(host)).map((c) => c.toLowerCase().replace(/\.$/, ""));
    return found.includes(`${code}.${target}`) ? "right" : "elsewhere";
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return code === "ENOTFOUND" || code === "ENODATA" ? "missing" : "unsure";
  }
}

// ---------- the hosting company --------------------------------------------------

// add: starts it off, and says what else it needs, if anything. ready: the
// address opens our pages, with its padlock.
export type Hosting = {
  add: (host: string) => Promise<{ ok: boolean; extra: DnsRecord | null }>;
  ready: (host: string) => Promise<boolean>;
  remove: (host: string) => Promise<boolean>;
  // Puts back any of these that have dropped off, where that can happen.
  keep?: (hosts: string[]) => Promise<void>;
};

export type Checked = { ok: true } | { ok: false; error: string; extra?: DnsRecord };

// Everything that has to be true before an artist's links use their address.
export async function checkDomain(d: { host: string; code: string; target: string }, resolver: Resolver, hosting: Hosting): Promise<Checked> {
  const dns = await dnsOf(d.host, d.code, d.target, resolver);
  if (dns === "missing") return { ok: false, error: "We can't see the record yet. New records can take up to an hour, sometimes longer. Your links work as they are until then." };
  if (dns === "elsewhere") return { ok: false, error: "There's a record there, but it points somewhere else. Check that \"Points to\" is exactly what's shown here." };
  if (dns === "unsure") return { ok: false, error: "We couldn't check just now. Try again in a minute." };
  const added = await hosting.add(d.host);
  if (added.extra) return { ok: false, error: "This address has been used on another service, so it needs one more record to prove it's yours.", extra: added.extra };
  if (!added.ok) return { ok: false, error: "We found your record, but couldn't finish connecting. Try again in a few minutes." };
  if (!(await hosting.ready(d.host))) return { ok: false, error: "Nearly there. We found your record and we're making the address secure. Check again in a couple of minutes." };
  return { ok: true };
}
