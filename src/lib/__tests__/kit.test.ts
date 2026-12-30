import assert from "node:assert/strict";
import test from "node:test";
import { kit, kitApi, KitError, type KitPerson } from "../kit/api.ts";
import { seal, unseal } from "../kit/seal.ts";
import { planPull, pushFan, syncTurn, type Job, type Pull, type Row, type Store, type Turn } from "../kit/sync.ts";

const here = { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" };
const person = (more: Partial<KitPerson> = {}): KitPerson => ({ id: 7, email_address: "sam@fan.test", first_name: "Sam", state: "active", created_at: "2026-12-01T00:00:00Z", ...more });
const job = (more: Partial<Job> = {}): Job => ({ fan: "f1", rev: 1, email: "sam@fan.test", name: "Sam", gone: false, dead: false, ...more });
const reply = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const list = (people: KitPerson[], next: string | null = null) => ({ subscribers: people, pagination: { has_next_page: !!next, end_cursor: next } });

// A pretend Kit: answers each request with whatever the test says, and notes them.
function fake(answer: (method: string, url: URL) => Response) {
  const calls: string[] = [];
  const k = kit("https://kit.test/v4", "secret-key", (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    calls.push(`${init.method} ${url.pathname.replace("/v4", "")}${init.body ? ` ${init.body}` : ""}`);
    return answer(init.method!, url);
  }) as typeof fetch);
  return { k, calls };
}

test("a database on this computer never talks to the real Kit", () => {
  assert.equal(kitApi(here), null);
  assert.equal(kitApi({ ...here, KIT_API_URL: "https://api.kit.com/v4" }), null);
  assert.equal(kitApi({ ...here, KIT_API_URL: "http://127.0.0.1:3500/" }), "http://127.0.0.1:3500");
  assert.equal(kitApi({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", KIT_API_URL: "http://127.0.0.1:3500" }), "https://api.kit.com/v4");
});

test("a saved key opens only for the same artist and server", () => {
  const s = seal("kit_abc", "server", "artist-1");
  assert.ok(!s.includes("kit_abc"));
  assert.equal(unseal(s, "server", "artist-1"), "kit_abc");
  assert.equal(unseal(s, "server", "artist-2"), null);
  assert.equal(unseal(s, "another", "artist-1"), null);
  assert.equal(unseal(`${s.slice(0, -2)}xx`, "server", "artist-1"), null);
  assert.equal(unseal("junk", "server", "artist-1"), null);
});

test("a fan is added, named or unsubscribed only when Kit differs", async () => {
  const cases: [Job, KitPerson | null, string, number][] = [
    [job(), null, "added", 2],
    [job(), person(), "same", 1],
    [job(), person({ first_name: null }), "named", 2],
    [job({ name: "Samuel" }), person(), "same", 1], // Kit's own name is kept
    [job(), person({ state: "cancelled" }), "same", 1], // they left in Kit: never put back
    [job({ gone: true }), person(), "unsubscribed", 2],
    [job({ gone: true }), null, "same", 1],
    [job({ gone: true }), person({ state: "cancelled" }), "same", 1],
    [job({ dead: true }), null, "same", 0],
  ];
  for (const [j, there, did, requests] of cases) {
    const { k, calls } = fake((m) => (m === "GET" ? reply(list(there ? [there] : [])) : reply(null, 204)));
    assert.equal(await pushFan(k, j), did);
    assert.equal(calls.length, requests);
  }
});

test("a fan with no name doesn't blank anything in Kit", async () => {
  const { k, calls } = fake((m) => (m === "GET" ? reply(list([])) : reply({}, 201)));
  await pushFan(k, job({ name: null }));
  assert.equal(calls[1], 'POST /subscribers {"email_address":"sam@fan.test"}');
});

test("Kit's refusals are told apart, and never hold the key or an email", async () => {
  for (const [status, problem] of [[401, "key"], [403, "access"], [404, "missing"], [422, "refused"], [429, "limit"], [500, "down"]] as const) {
    const { k } = fake(() => reply({ errors: ["sam@fan.test"] }, status));
    await assert.rejects(k.find("sam@fan.test"), (e: KitError) => e.problem === problem && !/secret-key|sam@/.test(e.message));
  }
  await assert.rejects(fake(() => reply({})).k.complained(), (e: KitError) => e.problem === "down");
});

const turn = (more: Partial<Turn> = {}): Turn => ({ everyone: false, forms: [1, 2], pull: null, looked: null, full: null, due: true, ...more });
const now = new Date("2026-12-30T10:00:00Z");

test("the first look is at everyone, later ones at what's new, and once a day at everyone again", () => {
  assert.equal(planPull(turn(), now).since, null);
  assert.deepEqual(planPull(turn(), now).steps.map((s) => s.kind), ["active", "active", "cancelled", "complained"]);
  const soon = planPull(turn({ looked: "2026-12-30T09:55:00Z", full: "2026-12-30T01:00:00Z" }), now);
  assert.equal(soon.since, "2026-12-30T08:55:00.000Z");
  assert.deepEqual(soon.steps.at(-1), { kind: "cancelled" });
  assert.equal(planPull(turn({ looked: "2026-12-30T09:55:00Z", full: "2026-12-29T09:00:00Z" }), now).since, null);
});

function memory(jobs: Job[] = []) {
  const seen = { took: [] as [string, Row[]][], done: [] as string[], pull: undefined as Pull | null | undefined, finished: null as { full: boolean } | null };
  const store: Store = {
    jobs: async (n) => jobs.splice(0, n),
    done: async (j) => void seen.done.push(j.fan),
    take: async (kind, rows) => void seen.took.push([kind, rows]),
    save: async (pull, finished) => void ((seen.pull = pull), (seen.finished = finished ?? seen.finished)),
  };
  return { store, seen };
}

test("a look goes through every page and form, and a deleted form doesn't stop it", async () => {
  const { k } = fake((_, url) => {
    if (url.pathname.endsWith("/forms/1/subscribers")) return url.searchParams.get("after") ? reply(list([person({ email_address: "two@fan.test" })])) : reply(list([person({ added_at: "2026-12-20T00:00:00Z" })], "c1"));
    if (url.pathname.endsWith("/forms/2/subscribers")) return reply({ errors: ["Not Found"] }, 404);
    return reply(list(url.searchParams.get("status") === "cancelled" ? [person({ canceled_at: "2026-12-25T00:00:00Z" })] : []));
  });
  const { store, seen } = memory();
  await syncTurn(k, store, turn(), () => false, now);
  assert.deepEqual(seen.took.map(([kind, rows]) => [kind, rows[0].email, rows[0].at]), [
    ["active", "sam@fan.test", "2026-12-20T00:00:00Z"],
    ["active", "two@fan.test", "2026-12-01T00:00:00Z"],
    ["cancelled", "sam@fan.test", "2026-12-25T00:00:00Z"],
  ]);
  assert.equal(seen.pull, null);
  assert.equal(seen.finished?.full, true);
});

test("out of time, it carries on from the same page next turn", async () => {
  let asked = 0;
  const { k } = fake(() => (asked++, reply(list([person()], asked === 1 ? "c1" : null))));
  const { store, seen } = memory();
  await syncTurn(k, store, turn({ forms: [1] }), () => asked >= 1, now);
  assert.equal(seen.pull?.after, "c1");
  assert.equal(seen.finished, null);
  await syncTurn(k, store, turn({ forms: [1], pull: seen.pull! }), () => false, new Date("2026-12-30T10:05:00Z"));
  assert.equal(seen.pull, null);
  assert.equal((seen.finished as unknown as { began: string }).began, now.toISOString()); // when it began, so nobody in between is missed
});

test("one address Kit refuses doesn't hold up the rest, but a wrong key stops everything", async () => {
  const jobs = [job({ fan: "bad", email: "bad@fan.test" }), job({ fan: "good" })];
  const { k } = fake((m, url) => (m === "GET" ? (url.searchParams.get("email_address") === "bad@fan.test" ? reply({}, 422) : reply(list([]))) : reply({}, 201)));
  const a = memory([...jobs]);
  await syncTurn(k, a.store, turn({ due: false }), () => false, now);
  assert.deepEqual(a.seen.done.sort(), ["bad", "good"]);
  const b = memory([...jobs]);
  await assert.rejects(syncTurn(fake(() => reply({}, 401)).k, b.store, turn(), () => false, now), (e: KitError) => e.problem === "key");
  assert.deepEqual(b.seen.done, []);
  assert.deepEqual(b.seen.took, []);
});

test("a quick look at who left stops at the ones it has seen, not at one with no date", async () => {
  const left = (email: string, canceled_at: string | null) => person({ email_address: email, state: "cancelled", canceled_at });
  let pages = 0;
  const { k } = fake((_, url) => {
    if (url.searchParams.get("status") !== "cancelled") return reply(list([]));
    return ++pages === 1 ? reply(list([left("a@fan.test", null)], "c1")) : reply(list([left("b@fan.test", "2026-12-30T09:30:00Z"), left("c@fan.test", "2026-12-01T00:00:00Z")], "c2"));
  });
  const { store, seen } = memory();
  await syncTurn(k, store, turn({ looked: "2026-12-30T09:55:00Z", full: "2026-12-30T01:00:00Z" }), () => false, now);
  assert.equal(pages, 2);
  assert.deepEqual(seen.took.flatMap(([, rows]) => rows.map((r) => r.email)), ["a@fan.test", "b@fan.test"]);
});
