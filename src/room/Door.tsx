"use client";

import { Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { cityById, countryName, findCities, type Town } from "@/lib/room/cities";
import { MAX_WORDS, ROOM_NAME, type Look } from "@/lib/room/room";
import { call } from "./api";
import { Room } from "./Room";
import { WorldMap } from "./WorldMap";

// A fan's way into Side Stage: from the button in an email, or by asking for one.
// Then their name, then their town if they like. One thing at a time.

type Props = {
  handle: string;
  name: string;
  artist: string;
  way: { k?: string; m?: string } | null; // what the link in their email carried
  join: string | null; // where to get on the list
  said: { name: string; town: string | null } | null; // in, but no name picked yet
  inside: { first: Look; me: { name: string; town: string | null } } | null;
};

export function Door(p: Props) {
  const router = useRouter();
  const again = () => router.refresh();
  const [editing, setEditing] = useState(false);

  // The code in the address has done its job (or can't): don't leave it lying around.
  const through = !!(p.inside || p.said);
  useEffect(() => {
    if (through && window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, [through]);

  if (p.inside && !editing)
    return (
      <div className="mx-auto w-full max-w-6xl px-3 py-3 sm:px-6 sm:py-6">
        <Room place={{ room: p.handle }} first={p.inside.first} artist={p.artist} me={p.inside.me} onOut={again} />
        <footer className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-1 pb-6 text-sm text-(--r-muted)">
          <button type="button" className="min-h-10 underline-offset-4 hover:underline" onClick={() => setEditing(true)}>
            Your name and town
          </button>
          <Leave handle={p.handle} artist={p.artist} onDone={again} />
          <a className="inline-flex min-h-10 items-center underline-offset-4 hover:underline" href="./privacy" target="_blank" rel="noopener">
            Privacy
          </a>
        </footer>
      </div>
    );
  if (p.inside || p.said)
    return (
      <NameAndTown
        {...p}
        start={p.inside ? p.inside.me : p.said!}
        isNew={!p.inside}
        onDone={() => {
          setEditing(false);
          again();
        }}
      />
    );
  return <Outside {...p} onIn={again} />;
}

// ---------- outside ---------------------------------------------------------------------------

function Outside({ handle, name, artist, way, join, onIn }: Props & { onIn: () => void }) {
  const place = { room: handle };
  const [used, setUsed] = useState(false);
  const [typing, setTyping] = useState(!way);
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const comeIn = async () => {
    setBusy(true);
    const a = await call(place, "enter", { ...way });
    if (a.ok) return onIn();
    setBusy(false);
    if (a.way === "used") setUsed(true);
    else if (a.way === "no") {
      setTyping(true);
      setError("That link has run out. Type your email and we'll send you a new one.");
    } else setError(a.error);
  };
  const ask = async (what: "link" | "again", body: Record<string, unknown>) => {
    setBusy(true);
    const a = await call(place, what, body);
    setBusy(false);
    setError(a.ok ? null : a.error);
    if (a.ok) setSent(true);
  };

  if (sent)
    return (
      <Card title="Check your email">
        <p className="text-(--r-muted)">{used && !typing ? "We've sent a new link to the email that came to. Press the button in it and you're in." : `If ${email.trim()} is on ${artist}'s list, a link is on its way. Press the button in it and you're in.`}</p>
        <p className="mt-3 text-sm text-balance text-(--r-muted)">Nothing after a few minutes? Look in your spam.</p>
        <button type="button" className={quiet} onClick={() => (setSent(false), setUsed(false), setTyping(true))}>
          Try another email
        </button>
      </Card>
    );
  if (way && !typing && !used)
    return (
      <Card title={`You're on ${artist}'s list.`} more="Come on in.">
        <p className="text-(--r-muted)">
          {name === ROOM_NAME ? "Side Stage is where" : `${name} is where`} {artist} shares songs first and talks with fans.
        </p>
        <button type="button" disabled={busy} onClick={() => void comeIn()} className={gold}>
          {busy ? "Opening the door" : "Come in"}
        </button>
        <Wrong>{error}</Wrong>
      </Card>
    );
  if (used && !typing)
    return (
      <Card title="That link's been used">
        <p className="text-(--r-muted)">Each one works once, so nobody else can come in as you. We can email you a new one.</p>
        <button type="button" disabled={busy} onClick={() => void ask("again", { key: way?.m ?? way?.k })} className={gold}>
          Email me a new link
        </button>
        <Wrong>{error}</Wrong>
      </Card>
    );
  return (
    <Card title={`${artist}'s ${name}`}>
      <p className="text-(--r-muted)">New songs first, and a chat with {artist} and other fans. It&apos;s for people on the email list.</p>
      <form
        className="mt-6"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void ask("link", { email });
        }}
      >
        <label htmlFor="room-email" className="text-sm font-medium">
          Your email
        </label>
        <input id="room-email" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} className={box} />
        <button type="submit" disabled={busy} className={gold}>
          <Mail className="size-5" aria-hidden /> Email me a link
        </button>
        <Wrong>{error}</Wrong>
      </form>
      {join && (
        <p className="mt-6 text-center text-sm text-(--r-muted)">
          Not on the list?{" "}
          <a href={join} className="text-(--r-text) underline underline-offset-4">
            Join it here
          </a>
        </p>
      )}
    </Card>
  );
}

// ---------- their name, then their town --------------------------------------------------------

function NameAndTown({ handle, artist, start, isNew, onDone }: Props & { start: { name: string; town: string | null }; isNew: boolean; onDone: () => void }) {
  const [step, setStep] = useState<"name" | "town">("name");
  const [name, setName] = useState(start.name);
  const [age, setAge] = useState(!isNew);
  const [town, setTown] = useState<Town | null>(cityById(start.town));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (where: Town | null) => {
    setBusy(true);
    const a = await call({ room: handle }, "join", { name, town: where?.id ?? null, age });
    setBusy(false);
    if (a.ok) return onDone();
    setError(a.error);
    if (/name|box/i.test(a.error)) setStep("name");
  };

  if (step === "name")
    return (
      <Card title="What should people call you?">
        <p className="text-balance text-(--r-muted)">{artist} and other fans see this. Nobody but {artist} ever sees your email.</p>
        <form
          className="mt-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setError("Type the name you want people to see.");
            if (!age) return setError("Tick the box to say you're 16 or over.");
            setError(null);
            setStep("town");
          }}
        >
          <label htmlFor="room-name" className="sr-only">
            Your name
          </label>
          <input id="room-name" value={name} maxLength={MAX_WORDS.name} autoComplete="nickname" autoFocus onChange={(e) => setName(e.target.value)} className={box} />
          {isNew && (
            <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
              <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} className="size-5 accent-(--r-accent)" />
              I&apos;m 16 or over
            </label>
          )}
          <button type="submit" className={gold}>
            Next
          </button>
          <Wrong>{error}</Wrong>
        </form>
      </Card>
    );
  return (
    <Card title="Where in the world are you?" wide>
      <p className="text-(--r-muted)">Light up your town on the map. Other fans see the town, nothing closer.</p>
      <WorldMap towns={{}} mine={town?.id} className="mt-6" />
      <TownPicker value={town} onPick={setTown} />
      <button type="button" disabled={busy || !town} onClick={() => void save(town)} className={gold}>
        {isNew ? "Put me on the map" : "Save"}
      </button>
      <button type="button" disabled={busy} onClick={() => void save(null)} className={quiet}>
        {isNew ? "Skip this" : "Take me off the map"}
      </button>
      <Wrong>{error}</Wrong>
    </Card>
  );
}

function TownPicker({ value, onPick }: { value: Town | null; onPick: (t: Town | null) => void }) {
  const id = useId();
  const [text, setText] = useState(value?.name ?? "");
  const [at, setAt] = useState(0);
  const found = value && text === value.name ? [] : findCities(text);
  const open = found.length > 0;
  const pick = (t: Town) => {
    onPick(t);
    setText(t.name);
  };
  return (
    <div className="relative mt-6">
      <label htmlFor={id} className="text-sm font-medium">
        Your town, or the closest big one
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${id}-${Math.min(at, found.length - 1)}` : undefined}
        autoComplete="off"
        value={text}
        placeholder="Start typing"
        className={box}
        onChange={(e) => {
          setText(e.target.value);
          setAt(0);
          if (value) onPick(null);
        }}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setAt((i) => (Math.min(i, found.length - 1) + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(found[Math.min(at, found.length - 1)]);
          }
        }}
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label="Towns" className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-(--r-line) bg-(--r-card) p-1.5 shadow-xl">
          {found.map((t, i) => (
            <li key={t.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => (e.preventDefault(), pick(t))} onPointerEnter={() => setAt(i)} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 aria-selected:bg-(--r-deep)">
              {t.name} <span className="text-sm text-(--r-muted)">{countryName(t.country)}</span>
            </li>
          ))}
        </ul>
      )}
      {!open && !value && text.trim().length > 2 && <p className="mt-2 text-sm text-(--r-muted)">We don&apos;t have that one yet. Try the closest big town.</p>}
    </div>
  );
}

// ---------- small parts -------------------------------------------------------------------------

function Leave({ handle, artist, onDone }: { handle: string; artist: string; onDone: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const go = async (what: "leave" | "bye") => {
    const a = await call({ room: handle }, what);
    if (!a.ok) return setError(a.error);
    box.current?.close();
    onDone();
  };
  return (
    <>
      <button type="button" className="min-h-10 underline-offset-4 hover:underline" onClick={() => box.current?.showModal()}>
        Leave
      </button>
      <dialog ref={box} aria-label="Leave" className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-(--r-round) border border-(--r-line) bg-(--r-card) p-6 text-base text-(--r-text) backdrop:bg-black/60">
        <h2 className="text-xl font-semibold">Leave the room?</h2>
        <p className="mt-2 text-(--r-muted)">You can lock up on this device and come back with a link, or go for good.</p>
        <button type="button" className={gold} onClick={() => void go("bye")}>
          Just on this device
        </button>
        <button type="button" className={quiet} onClick={() => void go("leave")}>
          Leave, and delete everything I wrote
        </button>
        <button type="button" className={quiet} onClick={() => box.current?.close()}>
          Stay
        </button>
        <p className="mt-3 text-sm text-(--r-muted)">You stay on {artist}&apos;s email list. Every email has a link to leave that.</p>
        <Wrong>{error}</Wrong>
      </dialog>
    </>
  );
}

const box = "mt-2 block h-13 w-full rounded-xl border border-(--r-line) bg-(--r-deep) px-4 text-base outline-none placeholder:text-(--r-muted) focus-visible:border-(--r-light)";
const gold = "mt-5 flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-(--r-accent) px-6 text-base font-semibold text-(--r-on-accent) transition-opacity disabled:opacity-40";
const quiet = "mt-2 flex min-h-12 w-full items-center justify-center rounded-xl px-6 text-[15px] text-(--r-muted) hover:text-(--r-text)";

const Wrong = ({ children }: { children: string | null }) => (children ? <p role="alert" className="mt-4 text-[15px]">{children}</p> : null);

function Card({ title, more, wide, children }: { title: string; more?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col justify-center overflow-hidden px-4 py-10">
      <div aria-hidden className="absolute inset-0 -z-20 bg-[radial-gradient(55%_45%_at_50%_0%,var(--r-glow),transparent)]" />
      {!wide && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 -z-10 w-[max(70rem,100%)] -translate-x-1/2 -translate-y-1/2 opacity-40">
          <WorldMap towns={{}} />
        </div>
      )}
      <div className={`fb-fade mx-auto w-full rounded-(--r-round) border border-(--r-line) bg-(--r-card) p-6 shadow-2xl sm:p-8 ${wide ? "max-w-2xl" : "max-w-md"}`}>
        <h1 className="font-(family-name:--r-title) text-[1.75rem] leading-tight font-bold tracking-tight text-balance">
          {title}
          {more && <span className="block">{more}</span>}
        </h1>
        <div className="mt-3 text-[17px] leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
