import "server-only";
import { promises as dns } from "node:dns";
import { domainTarget, HOST_ENV } from "@/lib/hosts";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkDomain, dnsOf, type Checked, type Hosting } from "./domain";
import { netlifyHosting } from "./netlify";
import { vercelHosting } from "./vercel";

export function domainLog(event: string, more: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ scope: "domains", event, ...more }));
}

// Null while artists can't connect their own web addresses on this builder yet.
export function domains(): { target: string; hosting: Hosting } | null {
  const target = domainTarget(HOST_ENV);
  const log = (event: string, status?: number) => domainLog(event, { status });
  const hosting = netlifyHosting(process.env, fetch, log) ?? vercelHosting(process.env, fetch, log);
  return target && hosting ? { target, hosting } : null;
}

// Asks Cloudflare and Google, not whichever DNS server the hosting has: the answer
// is the same everywhere, and it's fresh.
const resolver = new dns.Resolver({ timeout: 3000, tries: 2 });
resolver.setServers(["1.1.1.1", "8.8.8.8"]);

// "Check it now". The artist and address come from the database, never the browser.
export async function connect(artist: string, host: string, code: string): Promise<Checked> {
  const on = domains();
  const db = createAdminClient();
  if (!on || !db) return { ok: false, error: "This isn't switched on yet." };
  const checked = await checkDomain({ host, code, target: on.target }, resolver, on.hosting);
  if (!checked.ok) return checked;
  const { error } = await db.rpc("domain_checked", { p_artist: artist, p_host: host, p_ok: true });
  if (error) {
    domainLog("save_failed", { code: error.code });
    return { ok: false, error: "That didn't save. Try again." };
  }
  domainLog("connected", { artist });
  return { ok: true };
}

// They've let an address go. Take it off the hosting, unless another artist has since
// connected it. If this fails, the address only shows "This page isn't here".
export async function letGo(host: string): Promise<void> {
  const on = domains();
  const db = createAdminClient();
  if (!on || !db) return;
  const { data, error } = await db.from("artist_domains").select("artist_id").eq("host", host).not("connected_at", "is", null).limit(1);
  if (error || data.length > 0) return;
  if (!(await on.hosting.remove(host))) domainLog("left_behind", { host });
}

// Every few minutes (/api/email/run): is each connected address still pointing
// here? If not, links go back to the shared address until it is.
export async function recheckDomains(): Promise<void> {
  const on = domains();
  const db = createAdminClient();
  if (!on || !db) return;
  const { data, error } = await db.rpc("domains_due", { p_limit: 50 });
  if (error) return domainLog("due_failed", { code: error.code });
  const here: string[] = [];
  await Promise.all(
    (data as { artist_id: string; host: string; code: string }[]).map(async (d) => {
      const now = await dnsOf(d.host, d.code, on.target, resolver);
      if (now === "unsure") return;
      if (now === "right") here.push(d.host);
      else domainLog("missing", { artist: d.artist_id });
      const saved = await db.rpc("domain_checked", { p_artist: d.artist_id, p_host: d.host, p_ok: now === "right" });
      if (saved.error) domainLog("save_failed", { code: saved.error.code });
    }),
  );
  await on.hosting.keep?.(here);
}
