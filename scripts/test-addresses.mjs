// Artists' own links (docs/ADDRESSES.md, migration 0020) against the LOCAL Supabase:
// link names, two artists with the same funnel address, and own web addresses.
// With TEST_URL set (a running copy of the builder), it opens the pages too, as a
// fan would at each address. Makes throwaway artists, then deletes them.
// Run: npm run test:addresses
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import http from "node:http";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !ANON || !SERVICE) throw new Error("Missing env: run with --env-file=.env.local");
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(URL_)) throw new Error(`Refusing to run against a non-local database: ${URL_}`);

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, SERVICE, opts);
const anon = createClient(URL_, ANON, opts);
let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? ` (${detail})` : ""}`);
};
const must = ({ data, error }) => {
  if (error) throw new Error(error.message);
  return data;
};
const run = Date.now().toString(36);
const password = `test-${randomUUID()}`;
const users = [];
async function makeArtist(tag, name) {
  const email = `address-${tag}-${run}@funnel.test`;
  const { user } = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  users.push(user.id);
  if (name) must(await admin.from("profiles").update({ display_name: name }).eq("user_id", user.id));
  const client = createClient(URL_, ANON, opts);
  must(await client.auth.signInWithPassword({ email, password }));
  return { id: user.id, client };
}
const block = (id, type, props = {}) => ({ id, type, props, style: { align: "left", spaceAbove: "m", spaceBelow: "m", width: "normal", textColour: "text", hideOnPhone: false, hideOnDesktop: false } });
async function publish(artist, slug, title) {
  const id = must(await artist.client.from("funnels").insert({ name: title, slug }).select("id").single()).id;
  const steps = [
    { id: randomUUID(), name: "Start", slug: "start", type: "page", blocks: [block("hero1", "hero", { title, artist: "Test" }), block("form1", "form", { gift: "https://x.test/secret-gift" })] },
    { id: randomUUID(), name: "In", slug: "youre-in", type: "page", blocks: [block("hero2", "hero", { title: `${title} two` })] },
  ];
  must(await artist.client.rpc("save_funnel_draft", { p_funnel_id: id, p_doc: { name: title, slug, theme: {}, steps } }));
  must(await artist.client.rpc("publish_funnel", { p_funnel_id: id }));
  return { id, steps };
}
const pageAt = async (at) => must(await anon.rpc("page_at", at));
const address = async (a, name) => must(await a.client.rpc("my_address", name ? { p_name: name } : {}));

try {
  const [mia, leo, site] = await Promise.all([makeArtist("mia"), makeArtist("leo", `Mía & The ${run}`), makeArtist("site")]);

  // ---------- link names ----------
  const first = await address(mia, `Mía & The ${run}`);
  check("a link name comes from the artist's name", first.handle === `mia-the-${run}`, first.handle);
  check("a new artist isn't on the first artist's site", first.site === false && first.host === null);
  check("asking again changes nothing", (await address(mia, "Somebody Else")).handle === first.handle);
  check("the next artist with that name gets a 2", (await address(leo)).handle === `mia-the-${run}-2`);
  const pick = async (a, h) => must(await a.client.rpc("set_handle", { p_handle: h }));
  check("names already used are refused", (await pick(leo, first.handle)) === "taken");
  check("names the builder needs are refused", (await pick(leo, "admin")) === "taken" && (await pick(leo, "privacy")) === "taken");
  check("names that can't be an address are refused", (await pick(leo, "le o")) === "bad" && (await pick(leo, "x")) === "bad");
  check("an artist can pick their own", (await pick(leo, `Leo-${run}`)) === "saved" && (await address(leo)).handle === `leo-${run}`);
  check("their old one stays theirs", (await pick(mia, `mia-the-${run}-2`)) === "taken");

  // ---------- the same funnel address ----------
  const m = await publish(mia, "midnight", "Mia Midnight");
  const l = await publish(leo, "midnight", "Leo Midnight");
  const titleOf = (p) => p?.funnel?.steps[0].blocks[0].props.title;
  check("two artists can both have midnight", titleOf(await pageAt({ p_slug: "midnight", p_handle: first.handle })) === "Mia Midnight" && titleOf(await pageAt({ p_slug: "midnight", p_handle: `leo-${run}` })) === "Leo Midnight");
  check("an old link name still opens the right artist", titleOf(await pageAt({ p_slug: "midnight", p_handle: `mia-the-${run}-2` })) === "Leo Midnight");
  check("one artist can't use an address twice", (await mia.client.from("funnels").insert({ name: "x", slug: "midnight" })).error?.code === "23505");
  check("neither is on the first artist's site", (await pageAt({ p_slug: "midnight" })) === null);
  check("the gift link never reaches visitors", !JSON.stringify(await pageAt({ p_slug: "midnight", p_handle: first.handle })).includes("secret-gift"));
  check("an address nobody has is empty", (await pageAt({ p_slug: "midnight", p_handle: `nobody-${run}` })) === null);
  await mia.client.from("funnels").update({ on_site: true }).eq("id", m.id);
  check("an artist can't put themself on the first artist's site", (await pageAt({ p_slug: "midnight" })) === null);

  // The first artist: everyone who had a funnel before 0020.
  await address(site);
  must(await admin.from("artist_links").update({ on_site: true }).eq("artist_id", site.id));
  const siteSlug = `site-${run}`;
  await publish(site, siteSlug, "Site Song");
  check("the first artist's pages open on their site", titleOf(await pageAt({ p_slug: siteSlug })) === "Site Song");
  check("the code online today finds them too", must(await anon.rpc("get_published_funnel", { p_slug: siteSlug })).name === "Site Song");

  // ---------- who can see and change what ----------
  for (const t of ["artist_links", "artist_handles", "artist_domains"]) {
    const [seen, open] = await Promise.all([leo.client.from(t).select("artist_id"), anon.from(t).select("artist_id")]);
    check(`${t}: artists see their own rows only, visitors none`, (seen.data ?? []).every((r) => r.artist_id === leo.id) && !(open.data ?? []).length);
  }
  check("nobody writes these tables directly", !!(await leo.client.from("artist_handles").insert({ handle: `x-${run}`, artist_id: leo.id })).error && !!(await leo.client.from("artist_links").update({ on_site: true }).eq("artist_id", leo.id)).error);
  const host = `fans.mia-${run}.com`;
  for (const [fn, args] of [["domain_checked", { p_artist: leo.id, p_host: host, p_ok: true }], ["domains_due", {}], ["address_of", { p_artist: mia.id }], ["artist_card", { p_handle: first.handle }], ["published_by_id", { p_funnel: m.id }], ["fan_hello_on", { p_funnel: m.id, p_key: randomUUID() }], ["message_hosts", { p_messages: [] }], ["links_give", { p_artist: mia.id, p_name: "x" }]]) {
    const [a, b] = await Promise.all([leo.client.rpc(fn, args), anon.rpc(fn, args)]);
    check(`${fn} is for the server only`, !!a.error && !!b.error);
  }

  // ---------- an artist's own web address ----------
  const want = async (a, h) => must(await a.client.rpc("set_domain", { p_host: h }));
  const found = async (a, h, ok) => must(await admin.rpc("domain_checked", { p_artist: a.id, p_host: h, p_ok: ok }));
  await want(leo, host); // Leo types Mia's address
  await want(mia, host);
  check("typing an address does nothing by itself", (await pageAt({ p_slug: "midnight", p_host: host })) === null && (await address(mia)).host === null);
  await found(mia, host, true);
  check("connected: it opens that artist's page", titleOf(await pageAt({ p_slug: "midnight", p_host: host })) === "Mia Midnight");
  check("connected: their links use it", (await address(mia)).host === host && (await address(leo)).host === null);
  check("on its own it opens their newest funnel", (await pageAt({ p_host: host })).slug === "midnight");
  await found(mia, host, false);
  check("one missed check changes nothing", (await address(mia)).host === host);
  await found(mia, host, false);
  check("two in a row: links go back to the shared address", (await address(mia)).host === null);
  check("and the page still opens for anyone who gets there", titleOf(await pageAt({ p_slug: "midnight", p_host: host })) === "Mia Midnight");
  await found(mia, host, true);
  check("back again: links use it again", (await address(mia)).host === host);
  await found(leo, host, true); // the record now has Leo's code
  check("if the record moves to another artist, so does the address", titleOf(await pageAt({ p_slug: "midnight", p_host: host })) === "Leo Midnight" && (await address(mia)).host === null);
  await want(mia, host);
  await found(mia, host, true);
  await found(leo, `other.${host}`, true);
  check("a check of an address they've since changed is ignored", titleOf(await pageAt({ p_slug: "midnight", p_host: host })) === "Mia Midnight");
  check("a main domain can't be saved", !!(await leo.client.rpc("set_domain", { p_host: `leo-${run}.com` })).error);

  // ---------- fans ----------
  const joined = must(await admin.rpc("fan_join", { p_funnel_id: m.id, p_step_id: m.steps[0].id, p_form_id: "form1", p_email: `fan-${run}@fan.test`, p_name: "Fan", p_phone: "", p_city: "", p_consent: "yes", p_ip_hash: null, p_replaces: null }));
  const hello = async (f) => must(await admin.rpc("fan_hello_on", { p_funnel: f.id, p_key: joined.token }));
  check("a page knows its own fan, and not another artist's", (await hello(m)) !== null && (await hello(l)) === null);

  // ---------- the pages themselves ----------
  if (process.env.TEST_URL) {
    const at = new URL(process.env.TEST_URL);
    const open = (h, path, { method = "GET", body, headers = {} } = {}) =>
      new Promise((done, bad) => {
        const req = http.request({ host: at.hostname, port: at.port, path, method, headers: { host: h, ...headers } }, (res) => {
          let text = "";
          res.setEncoding("utf8").on("data", (d) => (text += d)).on("end", () => done({ status: res.statusCode, headers: res.headers, text }));
        });
        req.on("error", bad).end(body);
      });
    const builder = at.host;
    const NOT_HERE = "NEXT_HTTP_ERROR_FALLBACK;404"; // the words are in every page's code
    const links = new URL(process.env.NEXT_PUBLIC_LINKS_URL).host;
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    const canonical = (r) => /<link rel="canonical" href="([^"]+)"/.exec(r.text)?.[1];
    const goes = (r) => r.headers.location ?? /(?:NEXT_REDIRECT;\w+;|url=)([^;"\\]+)/.exec(r.text)?.[1];

    const s = await open(builder, `/f/${siteSlug}`);
    check("the first artist's page opens as it does today", s.text.includes("Site Song") && canonical(s) === `${siteUrl}/${siteSlug}`, canonical(s));
    check("its privacy link is their own site's", s.text.includes('href="/privacy"'));
    check("another artist's isn't there", (await open(builder, "/f/midnight")).text.includes(NOT_HERE));

    const r = await open(links, `/leo-${run}/midnight`);
    check("a link name opens its page", r.text.includes("Leo Midnight") && canonical(r) === `${process.env.NEXT_PUBLIC_LINKS_URL}/leo-${run}/midnight`, canonical(r));
    // With OLD_LINKS_HOSTS set: the shared address from before it changed.
    for (const h of (process.env.OLD_LINKS_HOSTS ?? "").split(",").filter(Boolean)) {
      const was = await open(h, `/leo-${run}/midnight`);
      check(`it still opens at the old shared address (${h})`, was.status === 200 && was.text.includes("Leo Midnight"), String(was.status));
      check("which says the new one is the real one", canonical(was) === `${process.env.NEXT_PUBLIC_LINKS_URL}/leo-${run}/midnight`, canonical(was));
      check("and the builder can't be opened there", (await open(h, "/api/fans")).status === 404);
    }
    // With ARTIST_OS_URL set, as the running copy has it: where artists sign in.
    const front = process.env.ARTIST_OS_URL;
    if (front) check("the shared address with nothing after it goes to the sign-in", goes(await open(links, "/")) === `${front}/`);
    check("its privacy page is linked", r.text.includes(`href="/leo-${run}/privacy"`));
    check("and so does its second page", (await open(links, `/leo-${run}/midnight/youre-in`)).text.includes("Leo Midnight two"));
    const old = goes(await open(links, `/mia-the-${run}-2/midnight/youre-in?from=friend`));
    check("an old link name moves on, with everything after it", old === `${process.env.NEXT_PUBLIC_LINKS_URL}/leo-${run}/midnight/youre-in?from=friend`, old);

    const o = await open(host, "/midnight");
    check("an own web address opens its page", o.text.includes("Mia Midnight") && canonical(o) === `https://${host}/midnight`, canonical(o));
    const moved = goes(await open(links, `/${first.handle}/midnight?m=1`));
    check("the shared link carries on to it", moved === `https://${host}/midnight?m=1`, moved);
    const home = goes(await open(host, "/"));
    check("on its own it goes to the newest funnel", home === "/midnight", home);
    check("somebody else's address shows nothing", (await open(`fans.nobody-${run}.com`, "/midnight")).text.includes(NOT_HERE));
    for (const h of [links, host]) {
      const [login, settings, api] = await Promise.all([open(h, "/login"), open(h, "/settings"), open(h, "/api/fans")]);
      check(`the builder can't be opened at ${h === links ? "the shared" : "an artist's"} address`, !/Sign in|Settings ·/.test(login.text + settings.text) && api.status === 404, `${login.status} ${settings.status} ${api.status}`);
    }
    check("the inside address of an own page doesn't open from outside", (await open(links, `/${host}/midnight`, { headers: { "x-fan-address": "1" } })).text.includes(NOT_HERE));
    const inside = await open(builder, `/d/${host}/midnight`, { headers: { "x-fan-address": "1" } });
    check("nor on the builder", !inside.text.includes("Mia Midnight"), String(inside.status));

    const card = await open(host, "/privacy");
    check("the privacy page names the artist", card.text.includes("Your privacy") && (await open(links, `/leo-${run}/privacy`)).text.includes(`Mía &amp; The ${run}`), String(card.status));

    const join = (h, body, origin) => open(h, "/api/join", { method: "POST", headers: { "content-type": "application/json", ...(origin && { origin }) }, body: JSON.stringify(body) });
    const fan = (n, more) => ({ stepId: m.steps[0].id, formId: "form1", email: `fan${n}-${run}@fan.test`, ...more });
    const j = await join(host, fan(1, { funnel: m.id, slug: "midnight" }));
    check("a fan can join on an own web address", j.status === 200 && JSON.parse(j.text).ok, j.text.slice(0, 90));
    const j2 = await join(links, { ...fan(2, { funnel: l.id, slug: "midnight" }), stepId: l.steps[0].id });
    const whose = must(await admin.from("fan_contacts").select("email, artist_id").like("email", `fan%-${run}@fan.test`));
    check("each fan lands on the right artist's list", j2.status === 200 && whose.find((f) => f.email.startsWith("fan1-"))?.artist_id === mia.id && whose.find((f) => f.email.startsWith("fan2-"))?.artist_id === leo.id);
    const pre = await open(builder, "/api/join", { method: "OPTIONS", headers: { origin: siteUrl } });
    const stranger = await open(builder, "/api/join", { method: "OPTIONS", headers: { origin: "https://evil.test" } });
    check("only the first artist's site may post across", pre.headers["access-control-allow-origin"] === siteUrl && stranger.status === 403);
    const track = (h, origin, id) => open(h, "/api/track", { method: "POST", headers: { origin, "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/140" }, body: JSON.stringify(id) });
    const seen = async (id) => must(await admin.from("funnel_events").select("view_id").eq("view_id", id)).length;
    const view = () => ({ t: "view", f: m.id, s: m.steps[0].id, vr: randomUUID(), vs: randomUUID(), v: randomUUID() });
    const [v1, v2] = [view(), view()];
    await track(host, `https://${host}`, v1);
    await track(host, "https://evil.test", v2);
    check("visits count from an artist's own address, and nowhere else", (await seen(v1.v)) === 1 && (await seen(v2.v)) === 0, `${await seen(v1.v)} ${await seen(v2.v)}`);
  }
} finally {
  await Promise.all(users.map((id) => admin.auth.admin.deleteUser(id)));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
