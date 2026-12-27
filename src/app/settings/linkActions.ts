"use server";

import { refresh } from "next/cache";
import { readHost, type DnsRecord } from "@/lib/domains/domain";
import { connect, domains, letGo } from "@/lib/domains/run";
import { HOST_ENV } from "@/lib/hosts";
import { createClient } from "@/lib/supabase/server";

// The buttons under "Your links" in Settings. The artist always comes from the
// session. Only connect() can switch an address on, once its record is there.

export type LinkState = { error?: string; saved?: boolean; extra?: DnsRecord };
const FAILED = "That didn't save. Try again.";

export async function saveHandle(_prev: LinkState, form: FormData): Promise<LinkState> {
  const typed = String(form.get("handle") ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const { data, error } = await (await createClient()).rpc("set_handle", { p_handle: typed });
  if (error) return { error: FAILED };
  if (data === "bad") return { error: "Use 2 to 40 letters and numbers. Dashes are fine in the middle." };
  if (data === "taken") return { error: `"${typed}" is taken. Try another.` };
  if (data === "too_many") return { error: "You've changed this too many times. Go back to one you've used before." };
  refresh();
  return { saved: true };
}

// Their address and code, or null when they haven't started.
async function mine() {
  const db = await createClient();
  const [{ data: d }, { data: l }] = await Promise.all([db.from("artist_domains").select("artist_id, host").maybeSingle(), db.from("artist_links").select("domain_code").maybeSingle()]);
  return { db, domain: d, code: (l?.domain_code as string | undefined) ?? null };
}

export async function startDomain(_prev: LinkState, form: FormData): Promise<LinkState> {
  if (!domains()) return { error: "This isn't switched on yet." };
  const read = readHost(String(form.get("host") ?? ""), HOST_ENV);
  if ("problem" in read) return { error: read.problem };
  const { db, domain } = await mine();
  const { error } = await db.rpc("set_domain", { p_host: read.host });
  if (error) return { error: FAILED };
  if (domain && domain.host !== read.host) await letGo(domain.host);
  refresh();
  return { saved: true };
}

export async function checkDomainNow(): Promise<LinkState> {
  const { domain, code } = await mine();
  if (!domain || !code) return { error: "Refresh this page and try again." };
  const checked = await connect(domain.artist_id, domain.host, code);
  if (!checked.ok) return { error: checked.error, extra: checked.extra };
  refresh();
  return { saved: true };
}

export async function stopDomain(): Promise<LinkState> {
  const { db, domain } = await mine();
  if (!domain) return { saved: true };
  const { error } = await db.rpc("remove_domain");
  if (error) return { error: FAILED };
  await letGo(domain.host); // off their links first, then off the hosting
  refresh();
  return { saved: true };
}
