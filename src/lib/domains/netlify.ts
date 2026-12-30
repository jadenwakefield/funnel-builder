import type { Hosting } from "./domain.ts";

// Connecting artists' web addresses on Netlify, where the builder runs. Each one
// is a "domain alias" of the project, and they all share its certificate (the
// padlock). Netlify recommends 50 at most and stops at about 100, so this suits a
// first group of artists (docs/ADDRESSES.md). Server only: the token can change
// everything in the Netlify account.
// https://open-api.netlify.com (updateSite, showSiteTLSCertificate, provisionSiteTLSCertificate)

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;
const MOST = 95;

export function netlifyHosting(env: Env, get: Fetch = fetch, log: (event: string, status?: number) => void = () => {}): Hosting | null {
  const token = (env.NETLIFY_DOMAINS_TOKEN ?? "").trim();
  // Netlify gives every running site its own SITE_ID.
  const site = (env.NETLIFY_DOMAINS_SITE || env.SITE_ID || "").trim();
  if (!token || !site) return null;

  const call = async (method: string, path = "", body?: object) => {
    const res = await get(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(site)}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body && { "content-type": "application/json" }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    return { status: res.status, ok: res.ok, json: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  };

  // Saving replaces Netlify's whole list, so it's always read first, and never
  // saved from a list we couldn't read: that would drop everyone else's address.
  const change = async (to: (now: string[]) => string[]): Promise<{ ok: boolean; changed: boolean }> => {
    const no = { ok: false, changed: false };
    const now = await call("GET");
    const list = now.json?.domain_aliases ?? [];
    if (!now.ok || now.json?.id === undefined || !Array.isArray(list)) return (log("read_failed", now.status), no);
    const next = [...new Set(to(list as string[]))];
    if (next.length === list.length && next.every((h) => list.includes(h))) return { ok: true, changed: false };
    if (next.length > MOST && next.length > list.length) return (log("full"), no);
    const saved = await call("PATCH", "", { domain_aliases: next });
    if (!saved.ok) return (log("save_failed", saved.status), no);
    return { ok: true, changed: true };
  };

  // Asks for a certificate that covers every address on the list.
  const secure = async (host: string) => {
    const cert = await call("GET", "/ssl");
    const covers = cert.json?.domains;
    if (cert.ok && Array.isArray(covers) && covers.includes(host)) return;
    const asked = await call("POST", cert.ok && Array.isArray(covers) && covers.length ? "/ssl/renew" : "/ssl");
    if (!asked.ok) log("certificate_failed", asked.status);
  };

  return {
    async add(host) {
      try {
        const { ok } = await change((now) => [...now, host]);
        return { ok, extra: null };
      } catch {
        log("add_failed");
        return { ok: false, extra: null };
      }
    },
    async ready(host) {
      try {
        // Any answer at all over https means the padlock is there.
        await get(`https://${host}/privacy`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(10_000) });
        return true;
      } catch {
        await secure(host).catch(() => log("certificate_failed"));
        return false;
      }
    },
    async remove(host) {
      try {
        return (await change((now) => now.filter((h) => h !== host))).ok;
      } catch {
        log("remove_failed");
        return false;
      }
    },
    // Two artists connecting in the same second could push one off the list.
    async keep(hosts) {
      try {
        if (hosts.length && (await change((now) => [...now, ...hosts])).changed) log("put_back");
      } catch {
        log("keep_failed");
      }
    },
  };
}
