"use server";

import { takesEmail } from "@/lib/mail/domains";
import { createClient } from "@/lib/supabase/server";
import type { ImportRow } from "@/lib/import";

// Adds part of an uploaded list (the page sends 500 at a time). The artist comes
// from the session. Before saving, it checks that each address's web address can
// get email at all: sending to dead ones is what gets a sender blocked. Only the
// part after the @ is looked up, never the address.

export type Added = { ok: true; added: number; already: number; left: number; dead: number } | { ok: false; error: string };

const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1);

export async function addFans(rows: ImportRow[], agreed: boolean): Promise<Added> {
  if (agreed !== true) return { ok: false, error: "Tick the box to say these people agreed to get your emails." };
  if (!Array.isArray(rows) || rows.length > 500) return { ok: false, error: "That list came through wrong. Try again." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "You've been signed out. Sign in and upload it again." };

  const clean = rows.filter((r) => typeof r?.email === "string").map((r) => ({ email: r.email, name: String(r.name ?? ""), city: String(r.city ?? "") }));
  const domains = [...new Set(clean.map((r) => domainOf(r.email)))];
  const good = new Set<string>();
  for (let i = 0; i < domains.length; i += 50) {
    const part = domains.slice(i, i + 50);
    const ok = await Promise.all(part.map((d) => takesEmail(d)));
    part.forEach((d, j) => ok[j] && good.add(d));
  }
  const keep = clean.filter((r) => good.has(domainOf(r.email)));
  const { data, error } = await supabase.rpc("fan_import", { p_rows: keep, p_agreed: true });
  if (error) return { ok: false, error: "That didn't save. Try again: nobody is added twice." };
  return { ok: true, ...(data as { added: number; already: number; left: number }), dead: clean.length - keep.length };
}
