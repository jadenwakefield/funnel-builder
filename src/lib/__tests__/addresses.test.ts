// Artists' own links (docs/ADDRESSES.md): which address a visitor came through,
// where links point, and what has to be true before an own web address is used.
// Run: npm run test:checks
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDomain, dnsOf, mainDomain, readHost, recordFor, type Hosting, type Resolver } from "../domains/domain.ts";
import { netlifyHosting } from "../domains/netlify.ts";
import { vercelHosting } from "../domains/vercel.ts";
import { fanPath, visitOf } from "../hosts.ts";
import { pageRoot } from "../site.ts";

const LIVE = {
  NEXT_PUBLIC_APP_URL: "https://fans.first.test",
  NEXT_PUBLIC_SITE_URL: "https://first.test",
  NEXT_PUBLIC_LINKS_URL: "https://links.test",
  DOMAIN_TARGET: "connect.links.test",
  BUILDER_HOSTS: "old.first.test",
};

test("which address a visitor came through", () => {
  const kind = (host: string | null, env: Record<string, string> = LIVE) => visitOf(host, env).kind;
  for (const h of ["fans.first.test", "first.test", "www.first.test", "old.first.test", "localhost:3100", "127.0.0.1:3100", "[::1]:3100", "10.0.0.4", "x--app.netlify.app", "app.vercel.app", "", null]) assert.equal(kind(h), "builder", String(h));
  for (const h of ["links.test", "LINKS.test:443", "www.links.test"]) assert.equal(kind(h), "links", h);
  assert.deepEqual(visitOf("Fans.Mia.test", LIVE), { kind: "own", host: "fans.mia.test" });
  // As it is online today, with none of the new settings: always the builder.
  for (const h of ["fans.first.test", "first.test", "fans.mia.test"]) assert.equal(kind(h, { NEXT_PUBLIC_APP_URL: LIVE.NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_SITE_URL: LIVE.NEXT_PUBLIC_SITE_URL }), "builder", h);
});

test("after the shared address changes, the old ones still work", () => {
  const now = { ...LIVE, NEXT_PUBLIC_LINKS_URL: "https://new.test", OLD_LINKS_HOSTS: "links.test, https://Older.test/" };
  for (const h of ["new.test", "links.test", "www.links.test", "older.test:443"]) assert.equal(visitOf(h, now).kind, "links", h);
  assert.equal(visitOf("fans.mia.test", now).kind, "own");
  assert.equal(visitOf("fans.first.test", now).kind, "builder");
  // Nobody can connect one as their own.
  for (const h of ["mia.links.test", "a.older.test", "a.new.test"]) assert.match((readHost(h, now) as { problem: string }).problem, /somebody else/, h);
});

test("an artist's address opens fan pages and nothing else", () => {
  const own = { kind: "own", host: "fans.mia.test" } as const;
  const links = { kind: "links" } as const;
  assert.equal(fanPath(own, "/"), "/d/fans.mia.test");
  assert.equal(fanPath(own, "/midnight/backstage"), "/d/fans.mia.test/midnight/backstage");
  assert.equal(fanPath(own, "/settings"), "/d/fans.mia.test/settings"); // a funnel address, not the builder's page
  assert.equal(fanPath(links, "/mia/midnight"), "/a/mia/midnight");
  assert.equal(fanPath(links, "/"), null);
  for (const p of ["/api/join", "/api/track", "/api/fan", "/_next/data/x", "/media/a"]) assert.equal(fanPath(own, p), "pass", p);
  for (const p of ["/api/fans", "/api/email/run", "/api/join/x"]) assert.equal(fanPath(own, p), null, p);
});

test("where an artist's links point", () => {
  const urls = { app: "https://app.test", site: "https://first.test", links: "https://links.test" };
  const mia = { handle: "mia", host: null, site: false };
  assert.equal(pageRoot(mia, urls), "https://links.test/mia");
  assert.equal(pageRoot({ ...mia, host: "fans.mia.test" }, urls), "https://fans.mia.test");
  assert.equal(pageRoot({ ...mia, site: true }, urls), "https://first.test");
  // Before there's a shared address, nobody else lands on the first artist's site.
  assert.equal(pageRoot(mia, { ...urls, links: "" }), "https://app.test/a/mia");
  assert.equal(pageRoot(mia, { app: "", site: "", links: "" }), "/a/mia");
  assert.equal(pageRoot({ ...mia, site: true }, { app: "", site: "", links: "" }), "/f");
});

test("the address an artist types", () => {
  const read = (t: string) => readHost(t, LIVE);
  assert.deepEqual(read(" https://Fans.Mia.com/hello?x "), { host: "fans.mia.com" });
  assert.deepEqual(read("music.mia.com.au"), { host: "music.mia.com.au" });
  assert.deepEqual(read("fans.beyoncé.com"), { host: "fans.xn--beyonc-gva.com" });
  const why = (t: string) => (read(t) as { problem: string }).problem;
  // Just their domain: their main website is never touched.
  for (const t of ["mia.com", "www.mia.com", "https://Mia.com/about"]) assert.deepEqual(read(t), { host: "fans.mia.com" }, t);
  assert.deepEqual(read("mia.com.au"), { host: "fans.mia.com.au" });
  for (const t of ["", "mia", "my song", "127.0.0.1", "a.b.netlify.app", "x.localhost", "-a.mia.com", "http://"]) assert.match(why(t), /doesn't look like/, t);
  for (const t of ["fans.first.test", "x.first.test", "mia.links.test", "a.connect.links.test"]) assert.match(why(t), /somebody else/, t);
  assert.equal(mainDomain("a.b.mia.co.nz"), "mia.co.nz");
  assert.deepEqual(recordFor("fans.mia.com.au", "abc", "connect.links.test"), { type: "CNAME", name: "fans", value: "abc.connect.links.test" });
});

const says = (r: string[] | string): Resolver => ({
  resolveCname: async () => {
    if (typeof r === "string") throw Object.assign(new Error(r), { code: r });
    return r;
  },
});

test("only the artist's own code counts, and a failed lookup proves nothing", async () => {
  const look = (r: string[] | string) => dnsOf("fans.mia.com", "abc", "connect.links.test", says(r));
  assert.equal(await look(["ABC.connect.links.test."]), "right");
  assert.equal(await look(["other.connect.links.test"]), "elsewhere"); // another artist's code
  assert.equal(await look("ENODATA"), "missing");
  assert.equal(await look("ENOTFOUND"), "missing");
  assert.equal(await look("ETIMEOUT"), "unsure");
  assert.equal(await look("ESERVFAIL"), "unsure");
});

test("connecting stops at the first thing that isn't ready", async () => {
  const d = { host: "fans.mia.com", code: "abc", target: "connect.links.test" };
  const did: string[] = [];
  const hosting = (more: Partial<Hosting> = {}): Hosting => ({
    add: async () => (did.push("add"), { ok: true, extra: null }),
    ready: async () => (did.push("ready"), true),
    remove: async () => true,
    ...more,
  });
  const right = says(["abc.connect.links.test"]);
  assert.equal((await checkDomain(d, says("ENOTFOUND"), hosting())).ok, false);
  assert.equal((await checkDomain(d, says(["shop.example.com"]), hosting())).ok, false);
  assert.deepEqual(did, []); // somebody else's address never reaches the hosting company
  const extra = { type: "TXT", name: "_vercel.mia.com", value: "x" } as const;
  assert.deepEqual((await checkDomain(d, right, hosting({ add: async () => ({ ok: false, extra }) }))) as object, { ok: false, error: "This address has been used on another service, so it needs one more record to prove it's yours.", extra });
  assert.equal((await checkDomain(d, right, hosting({ ready: async () => false }))).ok, false);
  assert.deepEqual(await checkDomain(d, right, hosting()), { ok: true });
});

test("what we ask Vercel", async () => {
  const env = { VERCEL_DOMAINS_TOKEN: "t", VERCEL_DOMAINS_PROJECT: "prj", VERCEL_DOMAINS_TEAM: "team" };
  assert.equal(vercelHosting({}), null);
  const calls: string[] = [];
  const fake = (answers: [number, unknown][]) => {
    calls.length = 0;
    return vercelHosting(env, (async (url: URL | string, init?: RequestInit) => {
      const u = new URL(url);
      const auth = (init?.headers as Record<string, string> | undefined)?.authorization;
      assert.equal(auth, u.hostname === "api.vercel.com" ? "Bearer t" : undefined, "the token only goes to Vercel");
      calls.push(`${init?.method} ${u.hostname === "api.vercel.com" ? u.pathname : u.host}`);
      const [status, body] = answers.shift()!;
      if (status === 0) throw new Error("no answer");
      return new Response(init?.method === "HEAD" ? null : JSON.stringify(body), { status });
    }) as typeof fetch)!;
  };
  assert.deepEqual(await fake([[404, {}], [200, { verified: true }]]).add("fans.mia.com"), { ok: true, extra: null });
  assert.deepEqual(calls, ["GET /v9/projects/prj/domains/fans.mia.com", "POST /v10/projects/prj/domains"]);
  assert.deepEqual(await fake([[200, { verified: true }]]).add("fans.mia.com"), { ok: true, extra: null });
  const verification = [{ type: "TXT", domain: "_vercel.mia.com", value: "vc" }];
  assert.deepEqual(await fake([[404, {}], [200, { verified: false, verification }]]).add("fans.mia.com"), { ok: false, extra: { type: "TXT", name: "_vercel.mia.com", value: "vc" } });
  assert.deepEqual(await fake([[200, { verified: false, verification }], [200, { verified: true }]]).add("fans.mia.com"), { ok: true, extra: null });
  assert.deepEqual(await fake([[404, {}], [403, {}]]).add("fans.mia.com"), { ok: false, extra: null });
  assert.equal(await fake([[200, { misconfigured: false }], [404, null]]).ready("fans.mia.com"), true);
  assert.equal(await fake([[200, { misconfigured: true }]]).ready("fans.mia.com"), false);
  assert.equal(await fake([[200, { misconfigured: false }], [0, null]]).ready("fans.mia.com"), false); // no padlock yet
  assert.equal(await fake([[404, {}]]).remove("fans.mia.com"), true);
  assert.equal(await fake([[500, {}]]).remove("fans.mia.com"), false);
});

test("Netlify: nobody else's address is ever dropped", async () => {
  const env = { NETLIFY_DOMAINS_TOKEN: "t", SITE_ID: "s1" };
  assert.equal(netlifyHosting({ SITE_ID: "s1" }), null);
  assert.equal(netlifyHosting({ NETLIFY_DOMAINS_TOKEN: "t" }), null);

  // A pretend Netlify that keeps a list, like the real one.
  const netlify = (aliases: string[] | null, { read = 200, save = 200, cert = ["app.test"] as string[] | null, padlock = true } = {}) => {
    const it = { aliases, calls: [] as string[] };
    const hosting = netlifyHosting(env, (async (url: URL | string, init?: RequestInit) => {
      const u = new URL(url);
      const ours = u.hostname === "api.netlify.com";
      assert.equal((init?.headers as Record<string, string> | undefined)?.authorization, ours ? "Bearer t" : undefined, "the token only goes to Netlify");
      it.calls.push(`${init?.method} ${ours ? u.pathname.replace("/api/v1/sites/s1", "") || "/" : u.host}`);
      if (!ours) {
        if (!padlock) throw new Error("certificate");
        return new Response(null, { status: 404 });
      }
      if (u.pathname.endsWith("/ssl") && init?.method === "GET") return cert ? Response.json({ domains: cert }) : Response.json({}, { status: 404 });
      if (init?.method === "POST") return Response.json({});
      if (init?.method === "GET") return Response.json(read === 200 ? { id: "s1", domain_aliases: it.aliases } : {}, { status: read });
      if (save === 200) it.aliases = (JSON.parse(String(init?.body)) as { domain_aliases: string[] }).domain_aliases;
      return Response.json({}, { status: save });
    }) as typeof fetch)!;
    return Object.assign(it, { hosting });
  };

  let n = netlify(["links.test", "fans.leo.com"]);
  assert.deepEqual(await n.hosting.add("fans.mia.com"), { ok: true, extra: null });
  assert.deepEqual(n.aliases, ["links.test", "fans.leo.com", "fans.mia.com"]);
  assert.equal((await n.hosting.add("fans.mia.com")).ok, true); // again: nothing to save
  assert.equal(n.calls.filter((c) => c.startsWith("PATCH")).length, 1);
  assert.equal(await n.hosting.remove("fans.leo.com"), true);
  assert.deepEqual(n.aliases, ["links.test", "fans.mia.com"]);
  await n.hosting.keep!(["fans.mia.com", "fans.leo.com"]);
  assert.deepEqual(n.aliases, ["links.test", "fans.mia.com", "fans.leo.com"]);

  n = netlify(null); // the first one ever
  assert.equal((await n.hosting.add("fans.mia.com")).ok, true);
  assert.deepEqual(n.aliases, ["fans.mia.com"]);

  // The list couldn't be read: save nothing, or everyone would lose theirs.
  n = netlify(["fans.leo.com"], { read: 500 });
  assert.equal((await n.hosting.add("fans.mia.com")).ok, false);
  assert.equal(await n.hosting.remove("fans.leo.com"), false);
  assert.deepEqual(n.calls, ["GET /", "GET /"]);

  assert.equal((await netlify([], { save: 422 }).hosting.add("fans.mia.com")).ok, false);
  const full = netlify(Array.from({ length: 95 }, (_, i) => `fans.a${i}.com`));
  assert.equal((await full.hosting.add("fans.mia.com")).ok, false);
  assert.equal(await full.hosting.remove("fans.a1.com"), true);

  assert.equal(await netlify([]).hosting.ready("fans.mia.com"), true);
  n = netlify([], { padlock: false });
  assert.equal(await n.hosting.ready("fans.mia.com"), false);
  assert.deepEqual(n.calls, ["HEAD fans.mia.com", "GET /ssl", "POST /ssl/renew"]);
  n = netlify([], { padlock: false, cert: null });
  await n.hosting.ready("fans.mia.com");
  assert.equal(n.calls.at(-1), "POST /ssl");
  n = netlify([], { padlock: false, cert: ["fans.mia.com"] }); // made, still arriving: don't ask twice
  await n.hosting.ready("fans.mia.com");
  assert.deepEqual(n.calls, ["HEAD fans.mia.com", "GET /ssl"]);
});
