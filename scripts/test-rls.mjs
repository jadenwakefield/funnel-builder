// RLS and function checks against the LOCAL Supabase (npx supabase start).
// Makes two throwaway artists, checks every rule, then deletes them.
// Run: npm run test:rls
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !ANON || !SERVICE) throw new Error("Missing env: run with --env-file=.env.local");
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL)) throw new Error(`Refusing to run against a non-local database: ${URL}`);

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, SERVICE, opts);
const anon = createClient(URL, ANON, opts);

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? ` (${detail})` : ""}`);
}

const run = Date.now().toString(36);
const password = `test-${randomUUID()}`;
async function makeArtist(tag) {
  const email = `rls-${tag}-${run}@funnel.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = createClient(URL, ANON, opts);
  const { error: e2 } = await client.auth.signInWithPassword({ email, password });
  if (e2) throw e2;
  return { id: data.user.id, client };
}

const doc = (slug, stepIds) => ({
  name: "Test funnel",
  slug,
  theme: {},
  steps: stepIds.map((id, i) => ({
    id,
    name: `Page ${i + 1}`,
    slug: `page-${i + 1}`,
    type: "page",
    blocks: [{ id: "f1", type: "form", props: { heading: "Join", gift: "https://example.com/secret.zip" }, style: {} }],
  })),
});

const a = await makeArtist("a");
const b = await makeArtist("b");
try {
  // Profiles are made on sign-up, own row only.
  const pa = await a.client.from("profiles").select("user_id");
  check("profile made on sign-up, artist sees only their own", pa.data?.length === 1 && pa.data[0].user_id === a.id);

  // A makes a funnel.
  const slugA = `rls-a-${run}`;
  const ins = await a.client.from("funnels").insert({ name: "A", slug: slugA }).select("id, artist_id").single();
  check("artist can create a funnel; artist_id comes from the session", ins.data?.artist_id === a.id, ins.error?.message);
  const fA = ins.data.id;
  const stepA1 = randomUUID();
  const stepA2 = randomUUID();
  const sv = await a.client.rpc("save_funnel_draft", { p_funnel_id: fA, p_doc: doc(slugA, [stepA1, stepA2]) });
  check("artist can save their draft", !sv.error, sv.error?.message);

  // Swapping two step slugs in one save works (slugs are parked first).
  const swapped = doc(slugA, [stepA1, stepA2]);
  swapped.steps[0].slug = "page-2";
  swapped.steps[1].slug = "page-1";
  const sw = await a.client.rpc("save_funnel_draft", { p_funnel_id: fA, p_doc: swapped });
  check("swapping two page addresses saves", !sw.error, sw.error?.message);

  // Spoofed artist_id is refused.
  const spoof = await a.client.from("funnels").insert({ name: "Spoof", slug: `rls-spoof-${run}`, artist_id: b.id });
  check("can't create a funnel for someone else (artist_id spoof)", !!spoof.error);

  // B can't see or touch A's funnel.
  const bSee = await b.client.from("funnels").select("id").eq("id", fA);
  check("other artist can't read the funnel", bSee.data?.length === 0);
  const bSteps = await b.client.from("funnel_steps").select("id").eq("funnel_id", fA);
  check("other artist can't read the steps", bSteps.data?.length === 0);
  const bUpd = await b.client.from("funnels").update({ name: "hacked" }).eq("id", fA).select("id");
  check("other artist can't rename the funnel", (bUpd.data?.length ?? 0) === 0);
  const bSave = await b.client.rpc("save_funnel_draft", { p_funnel_id: fA, p_doc: doc(slugA, [stepA1]) });
  check("other artist can't save over the draft", !!bSave.error);
  const bPub = await b.client.rpc("publish_funnel", { p_funnel_id: fA });
  check("other artist can't publish it", !!bPub.error);
  const bStep = await b.client.from("funnel_steps").insert({ funnel_id: fA, name: "x", slug: "x", artist_id: b.id });
  check("other artist can't add a step to it", !!bStep.error);
  const bDel = await b.client.from("funnels").delete().eq("id", fA).select("id");
  check("other artist can't delete it", (bDel.data?.length ?? 0) === 0);

  // B can't hijack A's step id through their own funnel.
  const slugB = `rls-b-${run}`;
  const fB = (await b.client.from("funnels").insert({ name: "B", slug: slugB }).select("id").single()).data.id;
  const hijack = await b.client.rpc("save_funnel_draft", { p_funnel_id: fB, p_doc: doc(slugB, [stepA1]) });
  check("can't take over another artist's step by its id", !!hijack.error);
  const stillA = await a.client.from("funnel_steps").select("funnel_id").eq("id", stepA1).single();
  check("the step still belongs to the first funnel", stillA.data?.funnel_id === fA);

  // Visitors (anon).
  const anonRead = await anon.from("funnels").select("id");
  check("visitors can't read the funnels table", (anonRead.data?.length ?? 0) === 0);
  const anonSteps = await anon.from("funnel_steps").select("id");
  check("visitors can't read the steps table", (anonSteps.data?.length ?? 0) === 0);
  const draftGet = await anon.rpc("get_published_funnel", { p_slug: slugA });
  check("a draft funnel isn't public", draftGet.data === null, draftGet.error?.message);
  const anonSave = await anon.rpc("save_funnel_draft", { p_funnel_id: fA, p_doc: doc(slugA, [stepA1]) });
  check("visitors can't save", !!anonSave.error);
  const anonPub = await anon.rpc("publish_funnel", { p_funnel_id: fA });
  check("visitors can't publish", !!anonPub.error);

  // Publish, then the public read.
  const pub = await a.client.rpc("publish_funnel", { p_funnel_id: fA });
  check("artist can publish", !pub.error, pub.error?.message);
  const live = await anon.rpc("get_published_funnel", { p_slug: slugA });
  check("published funnel is public", live.data?.steps?.length === 2, live.error?.message);
  check("the gift link is stripped from the public copy", !JSON.stringify(live.data ?? {}).includes("secret.zip"));
  check("the public copy has no artist id", !JSON.stringify(live.data ?? {}).includes(a.id));

  // Draft edits don't change the live copy until the next publish.
  await a.client.rpc("save_funnel_draft", { p_funnel_id: fA, p_doc: doc(slugA, [stepA1]) });
  const live2 = await anon.rpc("get_published_funnel", { p_slug: slugA });
  check("deleting a draft page leaves the live funnel alone", live2.data?.steps?.length === 2);

  // Versions: own only, written by publish only.
  const vA = await a.client.from("funnel_versions").select("id").eq("funnel_id", fA);
  check("artist sees their published version", vA.data?.length === 1);
  const vB = await b.client.from("funnel_versions").select("id").eq("funnel_id", fA);
  check("other artist can't see the versions", vB.data?.length === 0);
  const vIns = await a.client.from("funnel_versions").insert({ funnel_id: fA, content: {} });
  check("versions can't be written directly", !!vIns.error);

  // Archived funnels go offline.
  await a.client.from("funnels").update({ status: "archived" }).eq("id", fA);
  const gone = await anon.rpc("get_published_funnel", { p_slug: slugA });
  check("an archived funnel is offline", gone.data === null);

  // Validation in the database.
  const bad = await a.client.from("funnels").insert({ name: "Bad", slug: "Bad Slug!" });
  check("bad web addresses are refused", !!bad.error);
  const empty = await a.client.rpc("save_funnel_draft", { p_funnel_id: fA, p_doc: { name: "x", slug: slugA, theme: {}, steps: [] } });
  check("a funnel with no pages is refused", !!empty.error);

  // Photo uploads (0002): own folder only, images only, public to read.
  const png = new Blob([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0))], { type: "image/png" });
  const own = await a.client.storage.from("media").upload(`${a.id}/test-${run}.png`, png, { contentType: "image/png" });
  check("artist can upload a photo to their own folder", !own.error, own.error?.message);
  const other = await a.client.storage.from("media").upload(`${b.id}/sneak-${run}.png`, png, { contentType: "image/png" });
  check("artist can't upload into another artist's folder", !!other.error);
  const root = await a.client.storage.from("media").upload(`loose-${run}.png`, png, { contentType: "image/png" });
  check("uploads outside an artist folder are refused", !!root.error);
  const anonUp = await anon.storage.from("media").upload(`${a.id}/anon-${run}.png`, png, { contentType: "image/png" });
  check("visitors can't upload", !!anonUp.error);
  const notImage = await a.client.storage.from("media").upload(`${a.id}/x-${run}.html`, new Blob(["<script>"], { type: "text/html" }), { contentType: "text/html" });
  check("only images can be uploaded", !!notImage.error);
  const bDelPhoto = await b.client.storage.from("media").remove([`${a.id}/test-${run}.png`]);
  const still = await admin.storage.from("media").list(a.id);
  check("other artist can't delete the photo", (bDelPhoto.data?.length ?? 0) === 0 && still.data?.some((f) => f.name === `test-${run}.png`));
  const pubUrl = a.client.storage.from("media").getPublicUrl(`${a.id}/test-${run}.png`).data.publicUrl;
  const fetched = await fetch(pubUrl);
  check("fans can see an uploaded photo by its link", fetched.ok);
} finally {
  await admin.storage.from("media").remove([`${a.id}/test-${run}.png`]).catch(() => {});
  await admin.auth.admin.deleteUser(a.id);
  await admin.auth.admin.deleteUser(b.id);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
