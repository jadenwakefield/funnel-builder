// Side Stage checks against the LOCAL Supabase (migration 0025) and the builder
// running on this computer: who can get in, who can see what, and that one artist's
// room never leaks into another's. Makes throwaway artists and fans, then deletes
// them. Emails go to the local mailbox only.
// Run the builder, then: npm run test:room (BUILDER_URL if it isn't on http://localhost:3100)
import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes, randomUUID } from "node:crypto";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const MAIL = process.env.MAILPIT_URL;
const BUILDER = process.env.BUILDER_URL ?? "http://localhost:3100";
if (!URL_ || !ANON || !SERVICE || !MAIL) throw new Error("Missing env: run with --env-file=.env.local");
if (![URL_, BUILDER, MAIL].every((u) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u))) throw new Error("Refusing to run against anything but this computer");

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
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const scramble = (v) => createHash("sha256").update(`room:${v}`).digest("hex"); // as src/lib/room/run.ts

async function makeArtist(tag) {
  const email = `room-${tag}-${run}@funnel.test`;
  const { user } = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }));
  const client = createClient(URL_, ANON, opts);
  const { session } = must(await client.auth.signInWithPassword({ email, password }));
  const handle = `room-${tag}-${run}`;
  must(await admin.from("artist_handles").insert({ artist_id: user.id, handle, current: true }));
  const cookie = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  return { id: user.id, client, handle, cookie };
}
const makeFan = async (artist, name, more = {}) => must(await admin.from("fan_contacts").insert({ artist_id: artist.id, email: `${name}-${run}@fan.test`, name, source: "import", consent_text: "test", ...more }).select("id, email").single());
const makeMessage = async (artist, fan) => must(await admin.from("email_messages").insert({ artist_id: artist.id, fan_id: fan.id, kind: "welcome", subject: "s", body: "b", button_label: "", button_url: "", status: "sent", sent_at: new Date().toISOString() }).select("id").single()).id;

// One browser: keeps the cookies it's given.
function browser(start = "") {
  let jar = start;
  return async (body, headers = {}) => {
    const res = await fetch(`${BUILDER}/api/room`, { method: "POST", headers: { "content-type": "application/json", origin: BUILDER, cookie: jar, ...headers }, body: JSON.stringify(body) });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const name = pair.split("=")[0];
      jar = [...jar.split("; ").filter((x) => x && !x.startsWith(`${name}=`)), ...(pair.endsWith("=") ? [] : [pair])].join("; ");
    }
    const text = await res.text();
    return { status: res.status, text, body: text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : null, get jar() { return jar; } };
  };
}
const mailTo = async (address) => {
  for (let i = 0; i < 20; i++) {
    const found = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`)).json();
    if (found.messages?.length) return (await (await fetch(`${MAIL}/api/v1/message/${found.messages[0].ID}`)).json());
    await wait(250);
  }
  return null;
};
const mp3 = Buffer.concat([Buffer.from("ID3\x04\0\0\0\0\0\0", "latin1"), randomBytes(4000)]);

const a = await makeArtist("a");
const b = await makeArtist("b");
const songs = [];
try {
  const [amy, ben, cat, dan, zoe] = await Promise.all([makeFan(a, "amy", { city: "Sydney", country: "AU" }), makeFan(a, "ben"), makeFan(a, "cat"), makeFan(a, "dan"), makeFan(b, "zoe")]);
  const artist = browser(a.cookie);
  const other = browser(b.cookie);
  const A = { room: a.handle };
  const B = { room: b.handle };

  // ---------- nobody goes around the server ----------
  const tables = ["rooms", "room_fans", "room_keys", "room_posts", "room_hearts", "room_votes", "room_reports"];
  for (const [who, c] of [["signed-out visitors", anon], ["artists", a.client]]) {
    const reads = await Promise.all(tables.map((t) => c.from(t).select("*")));
    const writes = await c.from("rooms").insert({ artist_id: a.id });
    const calls = await Promise.all([c.rpc("room_look", { p_artist: a.id, p_member: null, p_version: 0 }), c.rpc("room_people", { p_artist: a.id }), c.rpc("room_enter", { p_artist: a.id, p_hash: "x", p_message: null, p_session: "y" }), c.rpc("room_say", { p_artist: a.id, p_member: null, p: {} })]);
    check(`${who} can't read or write the room's tables, or call its functions`, reads.every((r) => r.error) && !!writes.error && calls.every((r) => r.error));
  }

  // ---------- opening it ----------
  check("before it's opened there's no room", (await browser()({ ...A, do: "look" })).status === 404);
  check("a signed-out browser can't be the artist", (await browser()({ as: "artist", do: "save", open: true })).status === 401);
  check("a page on another site can't do anything", (await artist({ as: "artist", do: "save", open: true }, { origin: "https://evil.test" })).status === 403);
  check("the artist opens their room", (await artist({ as: "artist", do: "save", name: "", welcome: "Glad you're here.", open: true, fansTalk: true })).status === 200);
  check("and another artist opens theirs", (await other({ as: "artist", do: "save", name: "The Loft", welcome: "", open: true, fansTalk: true })).status === 200);

  // ---------- getting in ----------
  const amyOn = browser();
  check("outside, nothing in the room can be seen", (await amyOn({ ...A, do: "look" })).status === 401);
  const [known, unknown] = [await amyOn({ ...A, do: "link", email: ` ${amy.email.toUpperCase()} ` }), await amyOn({ ...A, do: "link", email: `nobody-${run}@fan.test` })];
  check("asking for a link says the same whether or not they're on the list", known.status === 200 && known.text === unknown.text);
  const mail = await mailTo(amy.email);
  const key = /side-stage\?k=([\w-]{43})/.exec(mail?.Text ?? "")?.[1];
  check("the fan gets an email with a link", !!key && /way into/.test(mail.Subject), mail?.Subject);
  check("the email can be unsubscribed from", /\/u\//.test(mail?.Text ?? ""));
  await wait(500);
  check("nobody else gets one", !(await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"nobody-${run}@fan.test"`)}`)).json()).messages?.length);
  const keys = must(await admin.from("room_keys").select("hash").eq("fan_id", amy.id));
  check("the link is only kept scrambled", keys.length === 1 && keys[0].hash === scramble(key));
  const page = await fetch(`${BUILDER}/a/${a.handle}/side-stage?k=${key}`);
  const html = await page.text();
  check("opening the page doesn't use the link up, or show anything from inside", page.status === 200 && must(await admin.from("room_keys").select("used_at").eq("hash", keys[0].hash).single()).used_at === null && !html.includes("Glad you&#x27;re here"));
  check("the link doesn't work in another artist's room", (await browser()({ ...B, do: "enter", k: key })).status === 403);
  const came = await amyOn({ ...A, do: "enter", k: key });
  check("the link lets them in", came.status === 200 && /ss-/.test(came.jar));
  check("once", (await browser()({ ...A, do: "enter", k: key })).body?.way === "used");
  check("a made-up link doesn't", (await browser()({ ...A, do: "enter", k: randomBytes(32).toString("base64url") })).body?.way === "no");
  check("they're not in until they've picked a name", (await amyOn({ ...A, do: "look" })).status === 401);
  check("and said they're 16 or over", (await amyOn({ ...A, do: "join", name: "Amy", town: "au-sydney" })).status === 400);
  check("a made-up town is refused", (await amyOn({ ...A, do: "join", name: "Amy", town: "au-nowhere", age: true })).status === 400);
  check("an email address isn't a name", (await amyOn({ ...A, do: "join", name: "amy@fan.test", age: true })).status === 400);
  const syd = (await import("../src/lib/room/cities.ts")).cityFrom("Sydney", "AU").id;
  check("then they are", (await amyOn({ ...A, do: "join", name: "Amy", town: syd, age: true })).status === 200);

  // By the button in one of the artist's emails.
  const byEmail = async (fan, name, town) => {
    const go = browser();
    const m = await makeMessage(a, fan);
    const first = await go({ ...A, do: "enter", m });
    if (first.status !== 200) throw new Error(`enter ${first.text}`);
    const joined = await go({ ...A, do: "join", name, town, age: true });
    if (joined.status !== 200) throw new Error(`join ${joined.text}`);
    return { go, m };
  };
  const { go: benOn, m: benKey } = await byEmail(ben, "Ben");
  check("the button in an email works once too", (await browser()({ ...A, do: "enter", m: benKey })).body?.way === "used");
  const zoeKey = await makeMessage(b, zoe);
  check("a button from another artist's email doesn't work here", (await browser()({ ...A, do: "enter", m: zoeKey })).body?.way === "no");
  const old = await makeMessage(a, dan);
  must(await admin.from("email_messages").update({ sent_at: new Date(Date.now() - 31 * 86400_000).toISOString() }).eq("id", old));
  check("nor one that's over 30 days old", (await browser()({ ...A, do: "enter", m: old })).body?.way === "no");
  const { go: catOn } = await byEmail(cat, "Cat");
  const { go: danOn } = await byEmail(dan, "Dan");

  // ---------- songs ----------
  const slot = (await artist({ as: "artist", do: "slot", type: "audio/mpeg", size: mp3.length })).body;
  const up = await fetch(slot.url, { method: "PUT", headers: { "content-type": slot.type }, body: mp3 });
  songs.push(slot.path);
  check("the artist can put an MP3 straight into storage", up.ok, String(up.status));
  const wave = "0z".repeat(32);
  const dropped = await artist({ as: "artist", do: "say", place: "stage", body: "New one", song: { path: slot.path, title: "Night Drive", seconds: 181, wave, keep: false } });
  check("and drop it on their stage", dropped.status === 200, dropped.text);
  const song = dropped.body.id;
  const inChat = (await artist({ as: "artist", do: "slot", type: "audio/mpeg", size: mp3.length })).body;
  await fetch(inChat.url, { method: "PUT", headers: { "content-type": inChat.type }, body: mp3 });
  songs.push(inChat.path);
  check("or in the chat", (await artist({ as: "artist", do: "say", place: "chat", song: { path: inChat.path, title: "Demo" } })).status === 200);
  const fake = (await artist({ as: "artist", do: "slot", type: "audio/mpeg", size: 10 })).body;
  await fetch(fake.url, { method: "PUT", headers: { "content-type": fake.type }, body: "<script>alert(1)</script>" });
  check("something that isn't a song is refused, and thrown away", (await artist({ as: "artist", do: "say", place: "stage", song: { path: fake.path, title: "x" } })).status === 400 && !!(await admin.storage.from("room-songs").download(fake.path)).error);
  check("one over 30 MB is refused", (await artist({ as: "artist", do: "slot", type: "audio/mpeg", size: 40e6 })).status === 400);
  check("another artist can't post their song", (await other({ as: "artist", do: "say", place: "stage", song: { path: slot.path, title: "Mine now" } })).status === 400);
  check("a fan can't get a place to put a song", (await amyOn({ ...A, do: "slot", type: "audio/mpeg", size: 10 })).status === 400);
  const listen = (jar, q) => fetch(`${BUILDER}/api/room/song/${song}?${new URLSearchParams(q)}`, { headers: { cookie: jar }, redirect: "manual" });
  const amyJar = (await amyOn({ ...A, do: "look" })).jar;
  const heard = await listen(amyJar, A);
  const file = heard.headers.get("location") ? await fetch(heard.headers.get("location")) : null;
  check("a fan in the room can play it", heard.status === 302 && (await file.arrayBuffer()).byteLength === mp3.length, String(heard.status));
  check("but not keep it, unless the artist says so", (await listen(amyJar, { ...A, keep: "1" })).status === 404);
  check("nobody outside can play it", (await listen("", A)).status >= 400 && (await listen(b.cookie, { as: "artist" })).status >= 400);
  check("songs can't be reached by guessing the address", !(await fetch(`${URL_}/storage/v1/object/public/room-songs/${slot.path}`)).ok && !!(await a.client.storage.from("room-songs").download(slot.path)).error);

  // ---------- talking ----------
  const say = (who, room, more) => who({ ...room, do: "say", ...more });
  check("a fan can talk in the chat", (await say(amyOn, A, { place: "chat", body: "Hello from Sydney" })).status === 200);
  const benSaid = (await say(benOn, A, { place: "chat", body: "This is great" })).body.id;
  check("and answer something on stage", (await say(benOn, A, { parent: song, body: "On repeat" })).status === 200);
  const pushy = await say(amyOn, A, { place: "stage", body: "I'm the artist", picture: "https://evil.test/x.png", song: { path: slot.path, title: "x" } });
  check("but not post on stage", pushy.status === 403 || pushy.status === 401, pushy.text);
  check("saying the same thing twice in a row is stopped", (await say(amyOn, A, { place: "chat", body: "Hello from Sydney" })).status >= 400);
  for (let i = 0; i < 5; i++) await say(catOn, A, { place: "chat", body: `line ${i}` });
  await say(catOn, A, { place: "chat", body: "line 5" });
  check("so is talking too fast", (await say(catOn, A, { place: "chat", body: "line 6" })).status >= 400);
  check("a picture from somewhere else is refused", (await artist({ as: "artist", do: "say", place: "stage", body: "x", picture: "https://evil.test/x.png" })).status === 400);
  const poll = (await artist({ as: "artist", do: "say", place: "stage", body: "Which one next?", poll: ["Fast", "Slow"] })).body.id;
  check("a fan can vote, and change their mind", (await amyOn({ ...A, do: "vote", post: poll, choice: 1 })).status === 200 && (await amyOn({ ...A, do: "vote", post: poll, choice: 2 })).status === 200 && (await amyOn({ ...A, do: "vote", post: poll, choice: 3 })).status >= 400);
  await artist({ as: "artist", do: "heart", post: benSaid, on: true });

  const seen = (await amyOn({ ...A, do: "look", version: 0 })).body;
  const night = seen.stage.find((p) => p.id === song);
  check("the fan sees the song, its length and shape, and who answered", night.song.title === "Night Drive" && night.song.seconds === 181 && night.song.wave === wave && night.replies[0].by.name === "Ben");
  check("the votes, and the artist's heart", seen.stage.find((p) => p.id === poll).poll[1].votes === 1 && seen.chat.find((p) => p.id === benSaid).loved === true);
  check("who's here, and which towns are lit", seen.people === 4 && seen.here >= 1 && JSON.stringify(seen.towns) === JSON.stringify({ [syd]: 1 }));
  const every = JSON.stringify(seen) + (await amyOn({ ...A, do: "earlier", place: "chat", before: new Date().toISOString() })).text;
  check("nothing a fan is sent holds an email, a file address or the artist's id", !/@|fan\.test|song_path|room-songs|unsubscribe/i.test(every) && !every.includes(a.id));
  const again = (await amyOn({ ...A, do: "look", version: seen.version })).body;
  check("with nothing new, only who's here is sent", again.version === seen.version && !("stage" in again));
  check("a fan can't do what the artist can", (await Promise.all([{ do: "people" }, { do: "pin", post: song, on: true }, { do: "putOut", who: randomUUID(), out: true }, { do: "save", open: false }, { do: "settle", post: benSaid }].map((x) => amyOn({ ...A, ...x })))).every((r) => r.status >= 400));

  // ---------- one artist, one room ----------
  const zoeOn = browser();
  await zoeOn({ ...B, do: "enter", m: zoeKey });
  await zoeOn({ ...B, do: "join", name: "Zoe", age: true });
  const zoeSaid = (await say(zoeOn, B, { place: "chat", body: "secret in B" })).body.id;
  check("a fan of one artist can't see another's room", (await zoeOn({ ...A, do: "look" })).status === 401 && (await amyOn({ ...B, do: "look" })).status === 401);
  const artistSees = (await artist({ as: "artist", do: "look" })).text;
  check("nor can another artist", artistSees.includes("Hello from Sydney") && !artistSees.includes("secret in B") && !(await other({ as: "artist", do: "look" })).text.includes("Hello from Sydney"));
  const reach = [
    await other({ as: "artist", do: "remove", post: benSaid }),
    await other({ as: "artist", do: "heart", post: benSaid, on: true }),
    await other({ as: "artist", do: "say", parent: song, body: "x" }),
    await zoeOn({ ...B, do: "heart", post: benSaid, on: true }),
    await zoeOn({ ...B, do: "vote", post: poll, choice: 1 }),
    await amyOn({ ...A, do: "remove", post: zoeSaid }),
  ];
  check("a post in another room can't be reached by its id", reach.every((r) => r.status >= 400), reach.map((r) => r.status).join());
  const benId = (await artist({ as: "artist", do: "people" })).body.find((p) => p.name === "Ben").id;
  await other({ as: "artist", do: "pin", post: song, on: true });
  await other({ as: "artist", do: "settle", post: benSaid });
  check("another artist can't remove a fan, pin or clear a flag here", (await other({ as: "artist", do: "putOut", who: benId, out: true })).status >= 400 && !must(await admin.from("room_posts").select("pinned_at").eq("id", song).single()).pinned_at);
  const list = (await artist({ as: "artist", do: "people" })).body;
  check("the artist sees their own people and emails, and nobody else's", list.length === 4 && list.every((p) => p.email.endsWith("@fan.test")) && !list.some((p) => p.name === "Zoe"));

  // ---------- keeping it nice ----------
  check("a fan can't take down somebody else's message", (await amyOn({ ...A, do: "remove", post: benSaid })).status >= 400);
  for (const f of [amyOn, catOn, amyOn]) await f({ ...A, do: "report", post: benSaid });
  const visible = async (who) => (await who({ ...A, do: "look" })).text.includes(benSaid);
  check("two fans asking leaves it up, and asking twice counts once", await visible(amyOn));
  check("the artist sees how many asked", (await artist({ as: "artist", do: "look" })).body.chat.find((p) => p.id === benSaid).reports === 2);
  check("fans don't", !/"reports"/.test((await benOn({ ...A, do: "look" })).text));
  await danOn({ ...A, do: "report", post: benSaid });
  check("the third hides it from other fans until the artist has looked", !(await visible(amyOn)) && (await visible(benOn)));
  await artist({ as: "artist", do: "settle", post: benSaid });
  check("It's fine puts it back", await visible(amyOn));
  const quiet = { as: "artist", do: "save", name: "", welcome: "", open: true };
  await artist({ ...quiet, fansTalk: false });
  check("with talking off, fans can't write", (await say(danOn, A, { place: "chat", body: "hi" })).status >= 400 && (await say(danOn, A, { parent: song, body: "hi" })).status >= 400);
  await artist({ ...quiet, fansTalk: true });

  await artist({ as: "artist", do: "putOut", who: benId, out: true });
  const after = (await amyOn({ ...A, do: "look" })).body;
  check("removing a fan takes them and everything they wrote out", (await benOn({ ...A, do: "look" })).status === 401 && !JSON.stringify(after).includes("Ben") && after.people === 3);
  const benAgain = await makeMessage(a, ben);
  check("and no link lets them back in", (await browser()({ ...A, do: "enter", m: benAgain })).body?.way === "no");
  await artist({ as: "artist", do: "putOut", who: benId, out: false });
  check("until the artist says so", (await browser()({ ...A, do: "enter", m: await makeMessage(a, ben) })).status === 200);

  must(await admin.from("fan_contacts").update({ unsubscribed_at: new Date().toISOString() }).eq("id", dan.id));
  check("unsubscribing closes the door straight away", (await danOn({ ...A, do: "look" })).status === 401 && (await amyOn({ ...A, do: "look", version: 0 })).body.people === 3);
  await catOn({ ...A, do: "leave" });
  check("a fan who leaves takes what they wrote with them, and stays on the list", must(await admin.from("room_fans").select("id").eq("fan_id", cat.id)).length === 0 && !(await amyOn({ ...A, do: "look" })).text.includes("line 1") && must(await admin.from("fan_contacts").select("unsubscribed_at").eq("id", cat.id).single()).unsubscribed_at === null);
  await artist({ as: "artist", do: "remove", post: song });
  check("taking a song down deletes the file", !!(await admin.storage.from("room-songs").download(slot.path)).error);
  await artist({ ...quiet, open: false, fansTalk: true });
  check("a shut room lets nobody in, and keeps everything", (await amyOn({ ...A, do: "look" })).status === 403 && (await artist({ as: "artist", do: "look" })).text.includes("Hello from Sydney"));
} finally {
  await admin.storage.from("room-songs").remove(songs);
  await Promise.all([a, b].map((x) => admin.auth.admin.deleteUser(x.id)));
}
const left = must(await admin.from("rooms").select("artist_id").in("artist_id", [a.id, b.id])).length;
check("deleting an artist deletes their room", left === 0);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
