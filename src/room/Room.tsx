"use client";

import { ArrowUp, EllipsisVertical, Flag, Heart, MessageCircle, Mic, Music, Pause, Pin, Play, Trash2, X } from "lucide-react";
import { useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { cityById } from "@/lib/room/cities";
import { ago, count, MAX_WORDS, roomName, titleFrom, withLinks, type Look, type Post } from "@/lib/room/room";
import { call, PlaceContext, usePlace, type Answer, type Place } from "./api";
import { SongCard, SongPlayer, usePlayer } from "./song";
import { useRoom } from "./useRoom";
import { LandList, WorldMap, type Lights } from "./WorldMap";

// Side Stage, as everyone in it sees it (docs/SIDE-STAGE.md). A wide screen shows
// the stage and the chat side by side; a phone has a tab for each, and the map.
// The colours come from whoever wraps it: --r-… (RoomLook.tsx).

type Tab = "stage" | "chat" | "map";
// Gets a song file up to storage (dropSong.ts). Only the artist's page brings this.
type SongUp = { path: string; seconds: number | null; wave: string | null };
export type PickSong = (file: File, onShare: (share: number) => void) => Promise<Answer<SongUp>>;
type Do = (what: string, body: Record<string, unknown>) => Promise<string | null>; // null: it worked

export type RoomProps = {
  place: Place;
  first: Look;
  artist: string;
  me: { name: string; town: string | null } | null; // null: the artist
  list?: { towns: Lights; lands: Lights; unknown: number }; // where everyone on the list is: the artist's own map only
  onOut: () => void;
  composer?: (refresh: () => Promise<void>) => ReactNode;
  side?: ReactNode; // on the right of the title
  pickSong?: PickSong; // the artist can drop a song straight into the chat
};

export function Room(props: RoomProps) {
  return (
    <PlaceContext value={props.place}>
      <SongPlayer>
        <Inside {...props} />
      </SongPlayer>
    </PlaceContext>
  );
}

// The time, in step for the whole page, and only once the page is running: the
// server's clock could be in another minute.
let clockNow = 0;
const everyHalfMinute = (tell: () => void) => {
  clockNow = Date.now();
  const t = setInterval(() => {
    clockNow = Date.now();
    tell();
  }, 30_000);
  return () => clearInterval(t);
};
const useNow = () => useSyncExternalStore(everyHalfMinute, () => clockNow || (clockNow = Date.now()), () => 0);

function Inside({ place, first, artist, me, list, onOut, composer, side, pickSong }: RoomProps) {
  const { look, older, addOlder, lost, refresh, patch } = useRoom(place, first, onOut);
  const [tab, setTab] = useState<Tab>("stage");
  const name = roomName(look.room.name);
  // On a phone the chat takes the screen, and the map is at the top of the page.
  const show = (t: Tab) => {
    setTab(t);
    if (t === "chat") requestAnimationFrame(() => document.getElementById("room-chat")?.scrollIntoView({ block: "end" }));
    if (t === "map") window.scrollTo({ top: 0 });
  };
  const mine = me?.town ?? null;

  const act: Do = async (what, body) => {
    const a = await call(place, what, body);
    if (a.ok && what === "remove") patch(String(body.post), () => null);
    await refresh();
    return a.ok ? null : a.error;
  };
  const heart = (p: Post) => {
    patch(p.id, (x) => ({ ...x, hearted: !x.hearted, hearts: x.hearts + (x.hearted ? -1 : 1) }));
    void act("heart", { post: p.id, on: !p.hearted });
  };
  const shared = { artist, asArtist: !me, act, heart, older, addOlder };
  const canWrite = !me || look.room.fansTalk;
  const waiting = [...look.chat, ...look.stage.flatMap((p) => p.replies ?? [])].filter((p) => p.reports).length;

  return (
    <div className="room @container text-(--r-text)">
      <header className="relative isolate overflow-hidden rounded-(--r-round) border border-(--r-line) bg-(--r-deep)">
        <div aria-hidden className="absolute inset-0 -z-20 bg-[radial-gradient(60%_80%_at_50%_0%,var(--r-glow),transparent)]" />
        <WorldMap towns={look.towns} lands={list?.lands} hereIn={look.hereIn} list={list?.towns} mine={mine} className="mx-auto max-w-[56rem] px-4 pt-6 pb-24 sm:px-8 sm:pb-14" />
        <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end gap-x-6 gap-y-3 bg-linear-to-t from-(--r-deep) from-40% to-transparent p-5 pt-16 sm:p-6 sm:pt-16">
          <div className="min-w-0">
            <h1 className="font-(family-name:--r-title) text-3xl leading-none font-bold tracking-tight text-balance sm:text-4xl">{name}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-(--r-muted)">
              {look.artistHere && me && (
                <span className="inline-flex items-center gap-1.5 font-medium text-(--r-text)">
                  <span aria-hidden className="room-live size-2 rounded-full bg-(--r-light)" />
                  {artist} is here
                </span>
              )}
              <span>{count(look.people, "fan")}</span>
              {look.here > 0 && <span>{look.here} here now</span>}
            </p>
          </div>
          {side && <div className="ml-auto flex flex-wrap gap-2">{side}</div>}
        </div>
      </header>

      <div className="sticky top-0 z-20 -mx-1 mt-3 flex items-center gap-1 bg-(--r-bg) px-1 py-2 @4xl:static @4xl:py-0">
        <div role="tablist" aria-label={name} className="flex flex-1 gap-1 rounded-full border border-(--r-line) bg-(--r-card) p-1 @4xl:hidden">
          {(["stage", "chat", "map"] as const).map((t) => (
            <button key={t} type="button" role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls={`room-${t}`} onClick={() => show(t)} className="min-h-10 flex-1 rounded-full text-sm font-medium text-(--r-muted) transition-colors aria-selected:bg-(--r-text) aria-selected:text-(--r-bg)">
              {{ stage: "Stage", chat: "Chat", map: "Map" }[t]}
            </button>
          ))}
        </div>
        <NowPlaying />
      </div>

      {lost && <p role="status" className="mt-3 rounded-xl border border-(--r-line) bg-(--r-card) px-4 py-3 text-sm">Lost touch with the room. Trying again.</p>}
      {waiting > 0 && !me && (
        <p role="status" className="mt-3 rounded-xl border border-(--r-line) bg-(--r-card) px-4 py-3 text-sm">
          Fans asked you to look at {count(waiting, "message")}. {waiting === 1 ? "It's" : "They're"} marked with a flag.
        </p>
      )}

      <div className="mt-3 grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
        <section id="room-stage" aria-label="Stage" className={`min-w-0 space-y-4 ${tab === "stage" ? "" : "@max-4xl:hidden"}`}>
          {look.room.welcome && <p className="px-1 text-[15px] leading-relaxed whitespace-pre-wrap text-(--r-muted)">{look.room.welcome}</p>}
          {composer?.(refresh)}
          <Stage key={look.stage.length ? "some" : "none"} look={look} canReply={canWrite} {...shared} />
        </section>
        <section id="room-chat" aria-label="Chat" className={`min-w-0 @4xl:sticky @4xl:top-4 ${tab === "chat" ? "" : "@max-4xl:hidden"}`}>
          <Chat look={look} canWrite={canWrite} pickSong={pickSong} {...shared} />
        </section>
        <section id="room-map" aria-label="Map" className={`min-w-0 @4xl:col-span-2 ${tab === "map" ? "" : "@max-4xl:hidden"}`}>
          {Object.keys(list?.lands ?? look.towns).length > 0 ? (
            <div className="rounded-(--r-round) border border-(--r-line) bg-(--r-card) p-5 sm:p-6">
              <h2 className="mb-4 font-semibold">{list ? "Where your list is" : "Where everyone is"}</h2>
              <LandList towns={list?.towns ?? look.towns} lands={list?.lands} unknown={list?.unknown} hereIn={look.hereIn} />
            </div>
          ) : (
            <p className="px-1 py-8 text-center text-sm text-(--r-muted) @4xl:hidden">Nobody is on the map yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function NowPlaying() {
  const { now, press } = usePlayer();
  if (!now) return null;
  return (
    <button type="button" onClick={() => press(now.id, { title: now.title, keep: false })} aria-label={`${now.on ? "Pause" : "Play"} ${now.title}`} className="flex min-h-11 max-w-36 items-center gap-2 rounded-full border border-(--r-line) bg-(--r-card) px-4 text-sm @4xl:hidden">
      {now.on ? <Pause className="size-4 shrink-0 fill-current" aria-hidden /> : <Play className="size-4 shrink-0 fill-current" aria-hidden />}
      <span className="truncate">{now.title}</span>
    </button>
  );
}

type Older = { older: { stage: Post[]; chat: Post[] }; addOlder: (where: "stage" | "chat", posts: Post[]) => void };
type Shared = Older & { artist: string; asArtist: boolean; act: Do; heart: (p: Post) => void };

// ---------- the stage ------------------------------------------------------------------

function Stage({ look, canReply, ...s }: Shared & { look: Look; canReply: boolean }) {
  const { all, more, loading, error, load } = useEarlier("stage", look.stage, s, 12);
  if (!all.length)
    return (
      <p className="rounded-(--r-round) border border-dashed border-(--r-line) px-6 py-12 text-center text-[15px] text-(--r-muted)">
        {s.asArtist ? "Drop a song or say hello. It shows up here for everyone in the room." : `${s.artist} hasn't posted yet. Say hello in the chat.`}
      </p>
    );
  return (
    <>
      {all.map((p) => (
        <StagePost key={p.id} post={p} canReply={canReply} {...s} />
      ))}
      <More show={more} loading={loading} error={error} onPress={load} />
    </>
  );
}

function StagePost({ post: p, canReply, ...s }: Shared & { post: Post; canReply: boolean }) {
  const [all, setAll] = useState(false);
  const [writing, setWriting] = useState(false);
  const replies = p.replies ?? [];
  const shown = all ? replies : replies.slice(-3);
  return (
    <article className="rounded-(--r-round) border border-(--r-line) bg-(--r-card) p-5 sm:p-6" data-post={p.id}>
      <div className="flex items-center gap-3">
        <Face name={s.artist} artist />
        <div className="min-w-0">
          <p className="truncate font-semibold">{s.artist}</p>
          <p className="flex items-center gap-1.5 text-xs text-(--r-muted)">
            <When at={p.at} />
            {p.pinned && (
              <span className="inline-flex items-center gap-1">
                · <Pin className="size-3" aria-hidden /> Pinned
              </span>
            )}
          </p>
        </div>
        <Options post={p} className="ml-auto" {...s} />
      </div>
      {p.body && <Words text={p.body} links className="mt-4 text-[17px] leading-relaxed" />}
      {p.picture && (
        // eslint-disable-next-line @next/next/no-img-element -- an artist's upload, already shrunk
        <img src={p.picture} alt="" loading="lazy" className="mt-4 max-h-[32rem] w-full rounded-2xl object-cover" />
      )}
      {p.song && (
        <div className="mt-4">
          <SongCard id={p.id} song={p.song} />
        </div>
      )}
      {p.poll && <Poll post={p} {...s} />}
      <div className="mt-4 flex items-center gap-2">
        <HeartButton post={p} onPress={() => s.heart(p)} big />
        {canReply && (
          <button type="button" onClick={() => setWriting((w) => !w)} aria-expanded={writing} className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm text-(--r-muted) hover:text-(--r-text)">
            <MessageCircle className="size-5" aria-hidden /> {replies.length ? count(replies.length, "reply", "replies") : "Reply"}
          </button>
        )}
      </div>
      {(replies.length > 0 || writing) && (
        <div className="mt-3 border-t border-(--r-line) pt-3">
          {replies.length > shown.length && (
            <button type="button" onClick={() => setAll(true)} className="mb-1 min-h-9 text-sm text-(--r-muted) underline-offset-4 hover:underline">
              Show all {replies.length} replies
            </button>
          )}
          <ul className="space-y-1">
            {shown.map((r) => (
              <Line key={r.id} post={r} face {...s} />
            ))}
          </ul>
          {writing && <Write key={p.id} label={`Reply to ${s.asArtist ? "your post" : s.artist}`} max={s.asArtist ? MAX_WORDS.stage : MAX_WORDS.reply} focus onSend={(body) => s.act("say", { parent: p.id, body })} onSent={() => setAll(true)} className="mt-3" />}
        </div>
      )}
    </article>
  );
}

function Poll({ post: p, asArtist, act }: Shared & { post: Post }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const options = p.poll!;
  const votes = options.reduce((n, o) => n + o.votes, 0);
  const mine = picked ?? p.voted ?? null;
  const results = asArtist || mine !== null;
  const vote = async (choice: number) => {
    setPicked(choice);
    const problem = await act("vote", { post: p.id, choice });
    setPicked(null);
    setError(problem);
  };
  return (
    <div className="mt-4 space-y-2" role="group" aria-label="Poll">
      {options.map((o, i) => {
        const share = votes ? Math.round((o.votes / votes) * 100) : 0;
        return (
          <button key={i} type="button" disabled={asArtist} aria-pressed={mine === i + 1} onClick={() => vote(i + 1)} className="relative flex min-h-12 w-full items-center overflow-hidden rounded-xl border border-(--r-line) px-4 text-left text-[15px] transition-colors enabled:hover:border-(--r-muted) aria-pressed:border-(--r-light)">
            {results && <span aria-hidden className="absolute inset-y-0 left-0 bg-[color-mix(in_oklab,var(--r-light)_20%,transparent)] transition-[width] duration-500" style={{ width: `${share}%` }} />}
            <span className="relative min-w-0 flex-1 py-2">{o.text}</span>
            {results && <span className="relative ml-3 text-sm text-(--r-muted) tabular-nums">{share}%</span>}
          </button>
        );
      })}
      <p className="text-sm text-(--r-muted)">{count(votes, "vote")}</p>
      {error && <p role="alert" className="text-sm">{error}</p>}
    </div>
  );
}

// ---------- the chat ----------------------------------------------------------------------

function Chat({ look, canWrite, pickSong, ...s }: Shared & { look: Look; canWrite: boolean; pickSong?: PickSong }) {
  const { all, more, loading, error, load } = useEarlier("chat", look.chat, s, 60);
  return (
    <div className="flex h-[min(44rem,calc(100dvh-7.5rem))] flex-col overflow-hidden rounded-(--r-round) border border-(--r-line) bg-(--r-card) @4xl:h-[min(46rem,calc(100dvh-2rem))]">
      <h2 className="border-b border-(--r-line) px-5 py-3.5 font-semibold @max-4xl:sr-only">Chat</h2>
      {/* Newest first in the page, drawn from the bottom up: it opens on the newest, and stays there. */}
      <ul tabIndex={0} aria-label="Messages" className="flex min-h-0 flex-1 flex-col-reverse gap-0.5 overflow-y-auto overscroll-contain px-4 py-4">
        {all.map((p, i) => {
          const older = all[i + 1];
          const same = older && older.by?.id === p.by?.id && new Date(p.at).getTime() - new Date(older.at).getTime() < 5 * 60_000;
          return <Line key={p.id} post={p} face={!same} {...s} />;
        })}
        {!all.length && <li className="m-auto text-center text-[15px] text-(--r-muted)">Nobody&apos;s said anything yet. Go first.</li>}
        {(more || error) && (
          <li className="py-2 text-center">
            <More show={more} loading={loading} error={error} onPress={load} />
          </li>
        )}
      </ul>
      <div className="border-t border-(--r-line) p-3">
        {canWrite ? <Write label={s.asArtist ? "Talk to your fans" : "Say something"} max={s.asArtist ? MAX_WORDS.stage : MAX_WORDS.chat} pickSong={pickSong} onSend={(body, song) => s.act("say", { place: "chat", body, ...(song && { song }) })} /> : <p className="px-2 py-2.5 text-sm text-(--r-muted)">Only {s.artist} can write right now.</p>}
      </div>
    </div>
  );
}

// One message. face: with who it's from, when it isn't the same person again.
function Line({ post: p, face, ...s }: Shared & { post: Post; face: boolean }) {
  const name = p.by?.name ?? s.artist;
  const town = cityById(p.by?.town)?.name;
  return (
    <li className={`group/line flex items-start gap-3 rounded-xl ${face ? "pt-2.5" : ""}`} data-line={p.id}>
      <div className="w-8 shrink-0">{face && <Face name={name} artist={!p.by} small />}</div>
      <div className="min-w-0 flex-1">
        {face && (
          <p className="flex items-baseline gap-2 text-sm">
            <span className="min-w-0 truncate font-semibold">{name}</span>
            {!p.by && <span className="shrink-0 rounded-full bg-(--r-text) px-2 py-px text-[11px] font-semibold text-(--r-bg)">Artist</span>}
            {town && <span className="min-w-0 truncate text-xs text-(--r-muted)">{town}</span>}
            <span className="shrink-0 text-xs text-(--r-muted)">
              <When at={p.at} />
            </span>
          </p>
        )}
        {p.body && <Words text={p.body} links={!p.by} className="text-[15px] leading-relaxed" />}
        {p.song && (
          <div className="mt-2">
            <SongCard id={p.id} song={p.song} small />
          </div>
        )}
        {p.loved && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-(--r-muted)">
            <Heart className="size-3 fill-(--r-light) text-(--r-light)" aria-hidden /> {s.asArtist ? "You" : s.artist} loved this
          </p>
        )}
        {p.reports && (
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs">
            <span className="inline-flex items-center gap-1 font-medium">
              <Flag className="size-3" aria-hidden /> {count(p.reports, "fan")} asked you to look at this
            </span>
            <button type="button" className="min-h-8 underline underline-offset-4" onClick={() => void s.act("settle", { post: p.id })}>
              It&apos;s fine
            </button>
          </p>
        )}
      </div>
      <HeartButton post={p} onPress={() => s.heart(p)} />
      <Options post={p} {...s} />
    </li>
  );
}

// ---------- small parts ---------------------------------------------------------------------

function HeartButton({ post: p, onPress, big }: { post: Post; onPress: () => void; big?: boolean }) {
  return (
    <button type="button" onClick={onPress} aria-pressed={p.hearted} aria-label={`Love this${p.hearts ? `, ${p.hearts} so far` : ""}`} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full text-sm text-(--r-muted) transition-colors hover:text-(--r-text) ${big ? "min-h-11 px-3" : "min-h-8 px-1.5"}`}>
      <Heart className={`${big ? "size-5" : "size-4"} transition-transform active:scale-125 ${p.hearted ? "fill-(--r-light) text-(--r-light)" : ""}`} aria-hidden />
      {p.hearts > 0 && <span className="tabular-nums">{p.hearts}</span>}
    </button>
  );
}

// Take down, pin, or ask the artist to look. Anything that can't be undone asks once more.
function Options({ post: p, asArtist, act, className = "" }: Shared & { post: Post; className?: string }) {
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState<"remove" | "putOut" | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const close = () => {
    setOpen(false);
    setSure(null);
    setSaid(null);
  };
  const run = async (what: string, body: Record<string, unknown>, done?: string) => {
    const problem = await act(what, body);
    if (problem || done) setSaid(problem ?? done!);
    else close();
  };
  const item = "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm whitespace-nowrap hover:bg-(--r-deep)";
  const stage = !p.by && !!p.replies;
  return (
    <div className={`relative shrink-0 ${className}`} onKeyDown={(e) => e.key === "Escape" && close()} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && close()}>
      <button type="button" aria-label="More" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} className="grid size-8 place-items-center rounded-full text-(--r-muted) hover:text-(--r-text)">
        <EllipsisVertical className="size-4" aria-hidden />
      </button>
      {open && (
        <div tabIndex={-1} className="absolute top-full right-0 z-30 min-w-52 rounded-xl border border-(--r-line) bg-(--r-card) p-1.5 shadow-xl outline-none">
          {said ? (
            <p role="status" className="max-w-60 px-3 py-2 text-sm">{said}</p>
          ) : sure ? (
            <>
              <p className="max-w-60 px-3 py-2 text-sm">{sure === "remove" ? "Take this down for good?" : `Remove ${p.by?.name} and everything they wrote? They can't come back in unless you let them.`}</p>
              <button type="button" autoFocus className={`${item} font-semibold`} onClick={() => void (sure === "remove" ? run("remove", { post: p.id }) : run("putOut", { who: p.by!.id, out: true }))}>
                {sure === "remove" ? "Yes, take it down" : "Yes, remove them"}
              </button>
              <button type="button" className={item} onClick={() => setSure(null)}>
                No, go back
              </button>
            </>
          ) : (
            <>
              {asArtist && stage && (
                <button type="button" className={item} onClick={() => void run("pin", { post: p.id, on: !p.pinned })}>
                  <Pin className="size-4" aria-hidden /> {p.pinned ? "Unpin" : "Pin to the top"}
                </button>
              )}
              {(p.mine || asArtist) && (
                <button type="button" className={item} onClick={() => setSure("remove")}>
                  <Trash2 className="size-4" aria-hidden /> Take it down
                </button>
              )}
              {asArtist && p.by && (
                <button type="button" className={item} onClick={() => setSure("putOut")}>
                  <Flag className="size-4" aria-hidden /> Remove {p.by.name}
                </button>
              )}
              {!asArtist && !p.mine && p.by && (
                <button type="button" className={item} onClick={() => void run("report", { post: p.id }, "Thanks. The artist will take a look.")}>
                  <Flag className="size-4" aria-hidden /> This isn&apos;t okay
                </button>
              )}
              {!asArtist && !p.mine && !p.by && <p className="px-3 py-2 text-sm text-(--r-muted)">Nothing to do here.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

type Chip = { title: string; share: number; done: SongUp | null };

function Write({ label, max, onSend, onSent, focus, pickSong, className = "" }: { label: string; max: number; onSend: (body: string, song?: SongUp & { title: string }) => Promise<string | null>; onSent?: () => void; focus?: boolean; pickSong?: PickSong; className?: string }) {
  const [text, setText] = useState("");
  const [song, setSong] = useState<Chip | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const turn = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!ready) return;
    setBusy(true);
    const problem = await onSend(body, song?.done ? { ...song.done, title: song.title } : undefined);
    setBusy(false);
    setError(problem);
    if (problem) return; // their words stay in the box
    setText("");
    setSong(null);
    onSent?.();
  };
  const ready = !busy && (song ? !!song.done && !!song.title.trim() : !!text.trim());
  const add = async (file: File) => {
    const mine = ++turn.current;
    setError(null);
    setSong({ title: titleFrom(file.name), share: 0, done: null });
    const a = await pickSong!(file, (share) => mine === turn.current && setSong((t) => t && { ...t, share }));
    if (mine !== turn.current) return; // they took it off
    setSong((t) => (a.ok && t ? { ...t, done: a.data } : null));
    if (!a.ok) setError(a.error);
  };
  return (
    <form onSubmit={send} className={className}>
      {song && (
        <div className="mb-2 flex items-center gap-2 rounded-2xl border border-(--r-line) bg-(--r-deep) py-1.5 pr-1.5 pl-4">
          <Music className="size-4 shrink-0 text-(--r-muted)" aria-hidden />
          <input value={song.title} maxLength={MAX_WORDS.title} aria-label="Song name" onChange={(e) => setSong({ ...song, title: e.target.value })} className="min-h-8 min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none" />
          <span role="status" className="shrink-0 text-xs text-(--r-muted) tabular-nums">{song.done ? "Ready" : `${Math.round(song.share * 100)}%`}</span>
          <button type="button" aria-label="Take the song off" onClick={() => (turn.current++, setSong(null))} className="grid size-8 shrink-0 place-items-center rounded-full text-(--r-muted) hover:text-(--r-text)">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}
      <div className={`flex items-end gap-2 rounded-3xl border border-(--r-line) bg-(--r-deep) py-1 pr-1 focus-within:border-(--r-muted) ${pickSong ? "pl-1" : "pl-4"}`}>
        {pickSong && (
          <>
            <button type="button" aria-label="Drop a song in the chat" title="Drop a song" onClick={() => files.current?.click()} className="grid size-10 shrink-0 place-items-center rounded-full text-(--r-muted) hover:text-(--r-text)">
              <Music className="size-5" aria-hidden />
            </button>
            <input ref={files} type="file" accept=".mp3,.m4a,audio/mpeg,audio/mp4" hidden data-pick="chat-song" onChange={(e) => (e.target.files?.[0] && void add(e.target.files[0]), (e.target.value = ""))} />
          </>
        )}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) void send(e);
          }}
          rows={1}
          maxLength={max}
          autoFocus={focus}
          placeholder={label}
          aria-label={label}
          className="field-sizing-content max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2 text-base outline-none placeholder:text-(--r-muted)"
        />
        <button type="submit" disabled={!ready} aria-label="Send" className="grid size-10 shrink-0 place-items-center rounded-full bg-(--r-accent) text-(--r-on-accent) transition-opacity disabled:opacity-35">
          <ArrowUp className="size-5" aria-hidden />
        </button>
      </div>
      {error && <p role="alert" className="mt-2 px-4 text-sm">{error}</p>}
    </form>
  );
}

const Words = ({ text, links, className }: { text: string; links?: boolean; className: string }) => (
  <p className={`break-words whitespace-pre-wrap ${className}`}>
    {links
      ? withLinks(text).map((t, i) =>
          t.href ? (
            <a key={i} href={t.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              {t.text}
            </a>
          ) : (
            t.text
          ),
        )
      : text}
  </p>
);

function When({ at }: { at: string }) {
  const now = useNow();
  return <time dateTime={at} suppressHydrationWarning>{now ? ago(at, now) : ""}</time>;
}

const hue = (s: string) => [...s].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 360, 7);

// The artist has the light on them. Fans have their first letter, in a colour of their own.
function Face({ name, artist, small }: { name: string; artist?: boolean; small?: boolean }) {
  const box = small ? "size-8 text-sm" : "size-11 text-base";
  if (artist)
    return (
      <span aria-hidden className={`grid ${box} shrink-0 place-items-center rounded-full bg-(--r-text) text-(--r-bg)`}>
        <Mic className={small ? "size-4" : "size-5"} />
      </span>
    );
  return (
    <span aria-hidden className={`grid ${box} shrink-0 place-items-center rounded-full font-semibold`} style={{ background: `oklch(0.36 0.07 ${hue(name)})`, color: `oklch(0.93 0.05 ${hue(name)})` }}>
      {[...name][0]?.toUpperCase()}
    </span>
  );
}

// Older posts, a page at a time.
function useEarlier(where: "stage" | "chat", fresh: Post[], { older, addOlder }: Older, page: number) {
  const place = usePlace();
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = new Set(fresh.map((p) => p.id));
  const all = [...fresh, ...older[where].filter((p) => !ids.has(p.id))];
  const load = async () => {
    const before = all.filter((p) => !p.pinned).at(-1)?.at;
    if (!before) return;
    setLoading(true);
    const a = await call<Post[]>(place, "earlier", { place: where, before });
    setLoading(false);
    setError(a.ok ? null : a.error);
    if (!a.ok) return;
    addOlder(where, a.data);
    if (a.data.length < page) setDone(true);
  };
  return { all, more: !done && fresh.length >= page, loading, error, load };
}

const More = ({ show, loading, error, onPress }: { show: boolean; loading: boolean; error: string | null; onPress: () => void }) => (
  <>
    {error && <p role="alert" className="text-sm">{error}</p>}
    {show && (
      <button type="button" disabled={loading} onClick={onPress} className="min-h-10 rounded-full border border-(--r-line) px-5 text-sm text-(--r-muted) hover:text-(--r-text)">
        {loading ? "Loading" : "Earlier"}
      </button>
    )}
  </>
);
