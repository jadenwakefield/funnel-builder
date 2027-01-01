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
  // Stats (0006, 0009): the server writes, the artist reads their own numbers.
  const [fan1, fan2, visit1, visit2, view1, view2, view3] = Array.from({ length: 7 }, () => randomUUID());
  const seen = (who, view, visitor, visit, more) =>
    who.rpc("track_view", { p_funnel_id: fA, p_step_id: stepA1, p_visitor_id: visitor, p_visit_id: visit, p_view_id: view, p_ip_hash: `rls-${run}`, ...more });
  const did = (who, view, type, block = "", label = "") => who.rpc("track_action", { p_view_id: view, p_type: type, p_block_id: block, p_label: label });
  const insta = { p_source: "instagram", p_campaign: "bio" };
  check("visitors and artists can't count visits themselves", !!(await seen(anon, view1, fan1, visit1, insta)).error && !!(await seen(a.client, view1, fan1, visit1, insta)).error);
  const v1 = await seen(admin, view1, fan1, visit1, insta);
  check("a visit is saved with where it came from", v1.data === true, v1.error?.message);
  check("the older call without a source still works", (await seen(admin, view2, fan2, visit2, {})).data === true);
  await seen(admin, view3, fan1, visit1, { p_source: "instagram", p_campaign: null });
  check("a source that isn't a plain name is refused", !!(await seen(admin, randomUUID(), fan1, visit1, { p_source: "https://x.com/<b>", p_campaign: null })).error);
  check("visitors and artists can't record actions themselves", !!(await did(anon, view1, "join")).error && !!(await did(a.client, view1, "join")).error);
  for (const [v, t, b, l] of [[view1, "play", "v1"], [view1, "play", "v1"], [view1, "click", "b1", "Tickets"], [view3, "join", "f1"], [randomUUID(), "join", "f1"]]) await did(admin, v, t, b, l);
  check("a made-up action is refused", !!(await did(admin, view1, "hack")).error);
  const kept = await a.client.from("funnel_actions").select("type").eq("funnel_id", fA);
  check("each action counts once a view, and only on a real view", kept.data?.map((r) => r.type).sort().join() === "click,join,play", JSON.stringify(kept.data ?? kept.error));
  check("another artist and visitors see no actions", ((await b.client.from("funnel_actions").select("type")).data?.length ?? 0) === 0 && ((await anon.from("funnel_actions").select("type")).data?.length ?? 0) === 0);
  check("artists can't change or remove actions", !!(await a.client.from("funnel_actions").delete().eq("funnel_id", fA)).error && !!(await a.client.from("funnel_actions").update({ label: "x" }).eq("funnel_id", fA)).error);
  const src = await a.client.rpc("funnel_sources", { p_since: null });
  check("sources: a fan who joins on a later page counts for where they came from", src.data?.some((r) => r.campaign === "bio" && r.visitors === 1 && r.joined === 1) && !src.data.some((r) => !r.source), JSON.stringify(src.data ?? src.error));
  const acts = await a.client.rpc("funnel_action_stats", { p_since: null });
  const of = (t) => acts.data?.find((r) => r.type === t && r.block_id === null)?.visitors;
  check("actions: people are counted once, with everyone who visited beside them", of("view") === 1 && of("play") === 1 && of("join") === 1, JSON.stringify(acts.data ?? acts.error));
  const perDay = await a.client.rpc("funnel_days", { p_since: null, p_tz: "Australia/Sydney" });
  check("visitors a day adds up", perDay.data?.reduce((n, r) => n + r.visitors, 0) === 2, JSON.stringify(perDay.data ?? perDay.error));
  // A/B test (0010): a fan counts for the first version they saw, and a join before seeing it doesn't count.
  await did(admin, view1, "test", "t1", "a");
  await did(admin, view3, "test", "t1", "b");
  await did(admin, view2, "test", "t1", "b");
  await did(admin, view2, "join", "f1");
  const ab = await a.client.rpc("funnel_tests", { p_funnel_id: fA });
  const abOf = (v) => ab.data?.find((r) => r.version === v);
  check("A/B test: each fan counts once, with what they did after seeing it", abOf("a")?.visitors === 1 && abOf("a")?.joined === 0 && abOf("b")?.visitors === 1 && abOf("b")?.joined === 1, JSON.stringify(ab.data ?? ab.error));
  check("another artist and visitors get no A/B results", (await b.client.rpc("funnel_tests", { p_funnel_id: fA })).data?.length === 0 && !!(await anon.rpc("funnel_tests", { p_funnel_id: fA })).error);
  const others = await Promise.all([b.client.rpc("funnel_sources", { p_since: null }), b.client.rpc("funnel_action_stats", { p_since: null }), b.client.rpc("funnel_days", { p_since: null, p_tz: "UTC" })]);
  check("another artist gets none of these numbers", others.every((r) => r.data?.length === 0));
  check("visitors can't ask for stats", !!(await anon.rpc("funnel_sources", { p_since: null })).error);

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

  // Fans (0003): single opt-in through fan_join(), server only.
  const join = (client, email, extra = {}) =>
    client.rpc("fan_join", {
      p_funnel_id: fA, p_step_id: stepA1, p_form_id: "f1", p_email: email, p_name: "Sam", p_phone: "",
      p_city: "", p_consent: "By joining, you agree…", p_ip_hash: `t-${run}`, p_replaces: null, ...extra,
    });
  const join0 = () => join(admin, `early-${run}@example.com`);
  const archived = await join0();
  check("an archived funnel can't take sign-ups", !!archived.error);
  await a.client.from("funnels").update({ status: "published" }).eq("id", fA);
  const anonJoin = await join(anon, `anon-${run}@example.com`);
  check("visitors can't call fan_join directly", !!anonJoin.error);
  const bJoin = await join(b.client, `b-${run}@example.com`);
  check("artists can't call fan_join directly", !!bJoin.error);
  const ok = await join(admin, `Fan-${run}@Example.com`);
  check("the server can save a fan to a live funnel", !ok.error && !!ok.data?.token, ok.error?.message);
  check("the form's gift link comes back to the fan who joined", ok.data?.gift === "https://example.com/secret.zip");
  const badForm = await join(admin, `x-${run}@example.com`, { p_form_id: "nope" });
  check("a form that isn't on the live page is refused", !!badForm.error);
  const again = await join(admin, `fan-${run}@example.com`, { p_name: "" });
  const aFans = await a.client.from("fan_contacts").select("email, name, artist_id");
  check(
    "joining twice keeps one entry, lower-case, name kept",
    !again.error && aFans.data?.length === 1 && aFans.data[0].email === `fan-${run}@example.com` && aFans.data[0].name === "Sam",
  );
  check("the fan belongs to the funnel's artist", aFans.data?.[0]?.artist_id === a.id);
  const bFans = await b.client.from("fan_contacts").select("id");
  check("other artists can't see your fans", (bFans.data?.length ?? 0) === 0);
  const anonFans = await anon.from("fan_contacts").select("id");
  check("visitors can't read fans", (anonFans.data?.length ?? 0) === 0);
  const aIns = await a.client.from("fan_contacts").insert({ artist_id: a.id, email: `fake-${run}@example.com`, consent_text: "x" });
  check("artists can't add fans by hand (no consent)", !!aIns.error);
  const unsubAnon = await anon.rpc("fan_unsubscribe", { p_token: ok.data?.token, p_confirm: true });
  check("visitors can't call fan_unsubscribe directly", !!unsubAnon.error);
  const peek = await admin.rpc("fan_unsubscribe", { p_token: ok.data?.token, p_confirm: false });
  check("opening the unsubscribe link alone doesn't unsubscribe", peek.data?.unsubscribed === false);
  const unsub = await admin.rpc("fan_unsubscribe", { p_token: ok.data?.token, p_confirm: true });
  check("the unsubscribe button unsubscribes", unsub.data?.unsubscribed === true);
  await join(admin, `fan-${run}@example.com`);
  const back = await admin.from("fan_contacts").select("unsubscribed_at").eq("artist_id", a.id).single();
  check("joining again after unsubscribing is a fresh yes", back.data?.unsubscribed_at === null);

  // Sign-ups per funnel (0021): joining a second funnel takes nothing off the first.
  const slugC = `rls-c-${run}`;
  const stepC = randomUUID();
  const fC = (await a.client.from("funnels").insert({ name: "C", slug: slugC }).select("id").single()).data.id;
  await a.client.rpc("save_funnel_draft", { p_funnel_id: fC, p_doc: doc(slugC, [stepC]) });
  await a.client.rpc("publish_funnel", { p_funnel_id: fC });
  const second = await join(admin, `fan-${run}@example.com`, { p_funnel_id: fC, p_step_id: stepC });
  await join(admin, `fan-${run}@example.com`, { p_funnel_id: fC, p_step_id: stepC });
  await join(admin, `other-${run}@example.com`, { p_funnel_id: fC, p_step_id: stepC });
  const joins = await a.client.from("funnel_joins").select("funnel_id, step_id");
  const joinsOf = (f) => joins.data?.filter((r) => r.funnel_id === f).length;
  check("each funnel keeps its own sign-ups, once per fan", !second.error && joinsOf(fA) === 1 && joinsOf(fC) === 2, JSON.stringify(joins.data ?? second.error));
  check("the sign-up is on the page they joined from", joins.data?.some((r) => r.funnel_id === fC && r.step_id === stepC));
  check("other artists and visitors can't see them", (await b.client.from("funnel_joins").select("fan_id")).data?.length === 0 && !!(await anon.from("funnel_joins").select("fan_id")).error);
  const named = await a.client.from("fan_contacts").select("email, funnels(name, slug)").eq("email", `fan-${run}@example.com`).single();
  check("the Fans page can still name the funnel they joined from last", named.data?.funnels?.slug === slugC, named.error?.message);
  check("artists can't change them", !!(await a.client.from("funnel_joins").delete().eq("funnel_id", fC)).error);
  await a.client.from("fan_contacts").delete().eq("email", `other-${run}@example.com`);
  check("removing a fan removes their count", (await a.client.from("funnel_joins").select("fan_id").eq("funnel_id", fC)).data?.length === 1);

  // Offers and unlock pages (migration 0007).
  const offerRow = { kind: "digital", name: "Pack", price_cents: 900, download_url: "https://example.com/secret-pack.zip" };
  const offA = await a.client.from("unlock_offers").insert(offerRow).select("id, artist_id").single();
  check("artist can add an offer; artist_id comes from the session", offA.data?.artist_id === a.id, offA.error?.message);
  const offB = await b.client.from("unlock_offers").insert(offerRow).select("id").single();
  check("other artists can't see your offers", (await b.client.from("unlock_offers").select("id").eq("id", offA.data?.id)).data?.length === 0);
  check("visitors can't read offers (or their download links)", ((await anon.from("unlock_offers").select("id")).data?.length ?? 0) === 0);
  const slugU = `rls-u-${run}`;
  const pageRow = { slug: slugU, song_title: "Song", artist_name: "A" };
  const pgA = await a.client.from("unlock_funnels").insert(pageRow).select("id, artist_id, status").single();
  check("artist can make an unlock page with no offers, as a draft", pgA.data?.artist_id === a.id && pgA.data?.status === "draft", pgA.error?.message);
  check("two unlock pages can't share an address", (await b.client.from("unlock_funnels").insert(pageRow)).error?.code === "23505");
  check("visitors can't read unlock pages directly", ((await anon.from("unlock_funnels").select("id")).data?.length ?? 0) === 0);
  check("artists can't put a page live themselves", !!(await a.client.from("unlock_funnels").update({ status: "live" }).eq("id", pgA.data?.id)).error);
  check("a page can't use another artist's offer", !!(await a.client.from("unlock_funnels").update({ free_offer_id: offB.data?.id }).eq("id", pgA.data?.id)).error);
  check("a page can use the artist's own offer", !(await a.client.from("unlock_funnels").update({ free_offer_id: offA.data?.id }).eq("id", pgA.data?.id)).error);
  check("a page can't go live without a snippet", !!(await admin.from("unlock_funnels").update({ status: "live" }).eq("id", pgA.data?.id)).error);
  const joinUnlock = (who, email) =>
    who.rpc("unlock_join", { p_funnel_id: pgA.data?.id, p_token: randomUUID().replace(/-/g, ""), p_email: email, p_segment: "listener", p_consent: "Yes", p_ip_hash: null });
  const fansFrom = async () => (await admin.from("fan_contacts").select("id").eq("unlock_funnel_id", pgA.data?.id)).data?.length;
  check("visitors and artists can't call unlock_join directly", !!(await joinUnlock(anon, `u1-${run}@example.com`)).error && !!(await joinUnlock(a.client, `u1-${run}@example.com`)).error);
  const preview = await joinUnlock(admin, `u1-${run}@example.com`);
  check("trying a draft page doesn't add a fan", !preview.error && (await fansFrom()) === 0, preview.error?.message);
  await admin.from("unlock_funnels").update({ status: "live", audio_url: "https://example.com/a.mp3" }).eq("id", pgA.data?.id);
  const joined = await joinUnlock(admin, `u2-${run}@example.com`);
  check("joining on a live page adds the fan", !joined.error && (await fansFrom()) === 1, joined.error?.message);
  check("artists and visitors can't read leads or orders", !(await a.client.from("unlock_leads").select("id")).data?.length && !(await a.client.from("unlock_orders").select("id")).data?.length && !(await anon.from("unlock_leads").select("id")).data?.length);
  const goneOffer = await a.client.from("unlock_offers").delete().eq("id", offA.data?.id);
  const afterDelete = await a.client.from("unlock_funnels").select("free_offer_id").eq("id", pgA.data?.id).single();
  check("deleting an offer takes it off the page, and the page stays", !goneOffer.error && afterDelete.data?.free_offer_id === null, goneOffer.error?.message);
} finally {
  await admin.storage.from("media").remove([`${a.id}/test-${run}.png`]).catch(() => {});
  await admin.auth.admin.deleteUser(a.id);
  await admin.auth.admin.deleteUser(b.id);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
