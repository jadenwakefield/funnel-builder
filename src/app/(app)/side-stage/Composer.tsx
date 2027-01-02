"use client";

import { ImageUp, ListChecks, Loader2, Music, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { shrinkImage } from "@/editor/shrink";
import { clock, MAX_WORDS, titleFrom } from "@/lib/room/room";
import { call } from "@/room/api";
import { dropSong, type Dropped } from "@/room/dropSong";
import { Wave } from "@/room/song";

// Where the artist drops something on their stage: words, a song, a picture or a
// poll. A song or picture can be dragged anywhere onto the box.

type Track = { file: string; title: string; keep: boolean; share: number; done: Dropped | null };

export function Composer({ refresh, onPosted }: { refresh: () => Promise<void>; onPosted: (p: { song: string | null }) => void }) {
  const [words, setWords] = useState("");
  const [track, setTrack] = useState<Track | null>(null);
  const [picture, setPicture] = useState<string | null>(null);
  const [poll, setPoll] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<"picture" | "post" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const songs = useRef<HTMLInputElement>(null);
  const pictures = useRef<HTMLInputElement>(null);
  const turn = useRef(0);

  const going = !!track && !track.done;
  // Closing the tab halfway through loses the song.
  useEffect(() => {
    if (!going) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [going]);

  const addSong = async (file: File) => {
    const mine = ++turn.current;
    setError(null);
    setTrack({ file: file.name, title: titleFrom(file.name), keep: false, share: 0, done: null });
    const a = await dropSong(file, (share) => mine === turn.current && setTrack((t) => t && { ...t, share }));
    if (mine !== turn.current) return; // they took it off, or picked another
    if (a.ok) setTrack((t) => t && { ...t, share: 1, done: a.data });
    else {
      setTrack(null);
      setError(a.error);
    }
  };
  const addPicture = async (file: File) => {
    setError(null);
    setBusy("picture");
    try {
      const body = new FormData();
      body.append("file", await shrinkImage(file));
      const res = await fetch("/api/media", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !json?.url) throw new Error(json?.error);
      setPicture(json.url);
    } catch (e) {
      setError((e as Error).message || "That picture didn't go up. Try again.");
    }
    setBusy(null);
  };
  const add = (file: File | undefined) => {
    if (!file) return;
    if (file.type.startsWith("image/")) void addPicture(file);
    else void addSong(file);
  };

  const ready = (words.trim() || track || picture || poll?.some((o) => o.trim())) && !going && !busy;
  const post = async () => {
    setBusy("post");
    const a = await call({ as: "artist" }, "say", {
      place: "stage",
      body: words,
      ...(track?.done && { song: { ...track.done, title: track.title, keep: track.keep } }),
      ...(picture && { picture }),
      ...(poll && { poll }),
    });
    setBusy(null);
    if (!a.ok) return setError(a.error);
    setError(null);
    setWords("");
    setTrack(null);
    setPicture(null);
    setPoll(null);
    onPosted({ song: track?.title.trim() ?? null });
    await refresh();
  };

  return (
    <div
      data-composer
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => (e.preventDefault(), setOver(false), add(e.dataTransfer.files[0]))}
      className={`rounded-2xl border bg-card p-5 transition-colors ${over ? "border-foreground/50 bg-accent" : ""}`}
    >
      <textarea value={words} onChange={(e) => setWords(e.target.value)} maxLength={MAX_WORDS.stage} rows={2} aria-label={poll ? "Your question" : "What's new?"} placeholder={poll ? "Ask your fans something" : "What's new? Drop a song here, or just say hello."} className="field-sizing-content max-h-80 min-h-14 w-full resize-none bg-transparent text-[17px] leading-relaxed outline-none placeholder:text-muted-foreground" />

      {track && (
        <div className="mt-3 rounded-xl border bg-background p-4">
          <div className="flex items-center gap-3">
            <Music className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <input value={track.title} maxLength={MAX_WORDS.title} aria-label="Song name" onChange={(e) => setTrack({ ...track, title: e.target.value })} className="min-w-0 flex-1 rounded-md border border-input bg-card px-3 py-2 text-[15px] font-semibold outline-none focus-visible:border-ring" />
            {track.done?.seconds && <span className="text-sm text-muted-foreground tabular-nums">{clock(track.done.seconds)}</span>}
            <Take label="Take the song off" onPress={() => (turn.current++, setTrack(null))} />
          </div>
          <div className="mt-3" style={{ "--r-light": "var(--foreground)", "--r-dot": "var(--input)" } as React.CSSProperties}>
            <Wave wave={track.done?.wave ?? undefined} share={track.share} />
          </div>
          <p role="status" className="mt-1 text-[0.8125rem] text-muted-foreground">{track.done ? "Ready to go" : `Uploading, ${Math.round(track.share * 100)}%`}</p>
          <label className="mt-3 flex min-h-9 cursor-pointer items-center gap-2.5 text-sm">
            <input type="checkbox" checked={track.keep} onChange={(e) => setTrack({ ...track, keep: e.target.checked })} className="size-4 accent-(--foreground)" />
            Let fans download it
          </label>
        </div>
      )}
      {picture && (
        <div className="relative mt-3 w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element -- their own upload */}
          <img src={picture} alt="" className="max-h-64 rounded-xl" />
          <span className="absolute top-2 right-2 rounded-full bg-background/85">
            <Take label="Take the picture off" onPress={() => setPicture(null)} />
          </span>
        </div>
      )}
      {poll && (
        <div className="mt-3 space-y-2">
          {poll.map((o, i) => (
            <input key={i} value={o} maxLength={MAX_WORDS.option} aria-label={`Choice ${i + 1}`} placeholder={`Choice ${i + 1}`} onChange={(e) => setPoll(poll.map((x, j) => (j === i ? e.target.value : x)))} className="block w-full rounded-lg border border-input bg-background px-3 py-2.5 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:border-ring" />
          ))}
          <div className="flex gap-2">
            {poll.length < 4 && (
              <Button variant="ghost" size="sm" onClick={() => setPoll([...poll, ""])}>
                Add a choice
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setPoll(null)}>
              No poll
            </Button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-1 border-t pt-3">
        <Button variant="ghost" size="sm" onClick={() => songs.current?.click()}>
          <Music aria-hidden /> Song
        </Button>
        <Button variant="ghost" size="sm" disabled={busy === "picture"} onClick={() => pictures.current?.click()}>
          {busy === "picture" ? <Loader2 className="animate-spin" aria-hidden /> : <ImageUp aria-hidden />} Picture
        </Button>
        <Button variant="ghost" size="sm" disabled={!!poll} onClick={() => setPoll(["", ""])}>
          <ListChecks aria-hidden /> Poll
        </Button>
        <Button className="ml-auto font-semibold" disabled={!ready} onClick={() => void post()}>
          {busy === "post" ? "Posting" : "Post it"}
        </Button>
      </div>
      <input ref={songs} type="file" accept=".mp3,.m4a,audio/mpeg,audio/mp4" hidden data-pick="song" onChange={(e) => (add(e.target.files?.[0]), (e.target.value = ""))} />
      <input ref={pictures} type="file" accept="image/*" hidden data-pick="picture" onChange={(e) => (add(e.target.files?.[0]), (e.target.value = ""))} />
    </div>
  );
}

const Take = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <button type="button" aria-label={label} onClick={onPress} className="grid size-9 place-items-center rounded-full text-muted-foreground hover:text-foreground">
    <X className="size-4" aria-hidden />
  </button>
);
