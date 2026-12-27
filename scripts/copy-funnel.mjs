// Copies one funnel from this computer's database to another (the online one):
// its settings, every page, the live version, and any uploaded photos.
//
//   npm run funnel:copy -- --slug music-video --to-env .env.live --owner you@example.com [--as new-slug] [--write]
//
// Dry run unless --write. The source is .env.local; the target's
// NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY come from --to-env.
// The owner must have signed in to the online builder once, so their account exists.
// New ids are made for the funnel and its pages, so a copy never clashes.
// Fans are not copied: they agreed to hear from you through the funnel they
// joined, and they stay where they joined.

import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const slug = arg("slug");
const toEnv = arg("to-env");
const ownerEmail = arg("owner")?.toLowerCase();
const newSlug = arg("as") ?? slug;
const write = process.argv.includes("--write");
if (!slug || !toEnv || !ownerEmail) {
  console.error("Usage: npm run funnel:copy -- --slug <funnel> --to-env <file> --owner <email> [--as <new address>] [--write]");
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync(toEnv, "utf8")
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const SRC_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const DST_URL = env.NEXT_PUBLIC_SUPABASE_URL;
if (!SRC_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Run with --env-file=.env.local (npm run funnel:copy does).");
if (!DST_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error(`${toEnv} needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.`);
if (DST_URL === SRC_URL && newSlug === slug) throw new Error("Same database and same address: use --as <new address>.");

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const src = createClient(SRC_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, opts);
const dst = createClient(DST_URL, env.SUPABASE_SERVICE_ROLE_KEY, opts);
const must = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

// 1. The funnel and its pages, from this computer.
// Two artists can use the same address (migration 0020): never guess between them.
const [funnel, another] = must(await src.from("funnels").select("*").eq("slug", slug).limit(2), "reading the funnel");
if (another) throw new Error(`More than one artist here has a funnel at "${slug}". Change one of them first.`);
if (!funnel) throw new Error(`No funnel at "${slug}" here.`);
const steps = must(await src.from("funnel_steps").select("*").eq("funnel_id", funnel.id).order("position"), "reading pages");

// 2. The owner online.
let owner = null;
for (let page = 1; !owner; page++) {
  const { users } = must(await dst.auth.admin.listUsers({ page, perPage: 1000 }), "finding the owner");
  owner = users.find((u) => u.email?.toLowerCase() === ownerEmail) ?? null;
  if (users.length < 1000) break;
}
if (!owner) throw new Error(`${ownerEmail} has no account online yet. Sign in to the online builder once, then run this again.`);
const taken = must(await dst.from("funnels").select("id").eq("slug", newSlug).eq("artist_id", owner.id).limit(1), "checking the address");
if (taken.length) throw new Error(`"${newSlug}" is already used by this artist online. Pick another with --as.`);

// 3. New ids, swapped everywhere they appear (published copy, buttons that go to a page).
const ids = new Map([[funnel.id, randomUUID()], ...steps.map((s) => [s.id, randomUUID()])]);
const swap = (v) => {
  let t = JSON.stringify(v);
  for (const [a, b] of ids) t = t.replaceAll(a, b);
  return JSON.parse(t);
};

// 4. Uploaded photos: copy each one into the owner's folder online.
const storagePrefix = `${SRC_URL}/storage/v1/object/public/media/`;
const everything = JSON.stringify([funnel, steps]);
const photos = [...new Set(everything.match(new RegExp(storagePrefix.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&") + "[\\w./-]+", "g")) ?? [])];
const urlMap = new Map();
for (const url of photos) {
  const name = url.slice(storagePrefix.length).split("/").pop();
  urlMap.set(url, { from: url.slice(storagePrefix.length), to: `${owner.id}/${name}` });
}

console.log(`Funnel "${funnel.name}" (${slug}) → ${DST_URL} as "${newSlug}", owner ${ownerEmail}`);
console.log(`  ${steps.length} pages: ${steps.map((s) => s.name).join(", ")}`);
console.log(`  live version: ${funnel.published ? `yes (published ${funnel.published_at})` : "no, draft only"}`);
console.log(`  uploaded photos to copy: ${photos.length}`);
if (!write) {
  console.log("\nDry run: nothing written. Add --write to copy it.");
  process.exit(0);
}

for (const [url, p] of urlMap) {
  const blob = must(await src.storage.from("media").download(p.from), `downloading ${p.from}`);
  must(await dst.storage.from("media").upload(p.to, blob, { contentType: blob.type, upsert: true }), `uploading ${p.to}`);
  urlMap.set(url, { ...p, newUrl: dst.storage.from("media").getPublicUrl(p.to).data.publicUrl });
}
const fix = (v) => {
  let t = JSON.stringify(swap(v));
  for (const [url, p] of urlMap) t = t.replaceAll(url, p.newUrl);
  return JSON.parse(t);
};

const published = funnel.published ? { ...fix(funnel.published), slug: newSlug } : null;
must(
  await dst.from("funnels").insert({
    id: ids.get(funnel.id),
    artist_id: owner.id,
    name: funnel.name,
    slug: newSlug,
    status: funnel.status,
    theme: fix(funnel.theme),
    settings: fix(funnel.settings),
    published,
    published_at: funnel.published_at,
  }),
  "writing the funnel",
);
must(
  await dst.from("funnel_steps").insert(
    steps.map((s) => ({
      id: ids.get(s.id),
      funnel_id: ids.get(funnel.id),
      artist_id: owner.id,
      position: s.position,
      name: s.name,
      slug: s.slug,
      type: s.type,
      draft: fix(s.draft),
      seo: fix(s.seo),
      config: fix(s.config),
    })),
  ),
  "writing pages",
);
if (published) {
  must(await dst.from("funnel_versions").insert({ funnel_id: ids.get(funnel.id), artist_id: owner.id, content: published }), "writing the live version");
}
console.log(`\nCopied. Edit it at /edit/${ids.get(funnel.id)}`);
