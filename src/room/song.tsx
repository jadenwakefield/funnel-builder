"use client";

import { Download, Pause, Play } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { clock, type Song } from "@/lib/room/room";
import { songSrc, usePlace } from "./api";

// One player for the whole room: pressing play on a song stops the last one, and a
// song keeps going while someone looks at the chat or the map.

type Playing = { id: string; title: string; on: boolean; at: number; long: number; failed: boolean };
type Player = { now: Playing | null; press: (id: string, song: Song) => void; seek: (share: number) => void };
const PlayerContext = createContext<Player>({ now: null, press: () => {}, seek: () => {} });
export const usePlayer = () => useContext(PlayerContext);

export function SongPlayer({ children }: { children: ReactNode }) {
  const place = usePlace();
  const audio = useRef<HTMLAudioElement>(null);
  const [now, setNow] = useState<Playing | null>(null);
  const set = (change: Partial<Playing>) => setNow((n) => n && { ...n, ...change });

  const press = useCallback(
    (id: string, song: Song) => {
      const a = audio.current;
      if (!a) return;
      if (a.dataset.song === id && !a.error) return void (a.paused ? a.play().catch(() => {}) : a.pause());
      a.dataset.song = id;
      a.src = songSrc(place, id);
      setNow({ id, title: song.title, on: true, at: 0, long: song.seconds ?? 0, failed: false });
      a.play().catch((e: Error) => e.name !== "AbortError" && setNow((n) => n && { ...n, on: false, failed: e.name !== "NotAllowedError" }));
    },
    [place],
  );
  const seek = useCallback((share: number) => {
    const a = audio.current;
    if (a && Number.isFinite(a.duration)) a.currentTime = share * a.duration;
  }, []);

  // The name on a phone's lock screen.
  const title = now?.title;
  useEffect(() => {
    if (title && "mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title });
  }, [title]);

  const player = useMemo(() => ({ now, press, seek }), [now, press, seek]);
  return (
    <PlayerContext.Provider value={player}>
      {children}
      <audio
        ref={audio}
        preload="none"
        onPlay={() => set({ on: true, failed: false })}
        onPause={() => set({ on: false })}
        onEnded={() => set({ on: false, at: 0 })}
        onTimeUpdate={(e) => set({ at: e.currentTarget.currentTime })}
        onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && set({ long: e.currentTarget.duration })}
      />
    </PlayerContext.Provider>
  );
}

const STEPS = 64;
const levels = (wave: string | undefined) => (wave ? [...wave].map((c) => parseInt(c, 36) / 35) : Array.from({ length: STEPS }, () => 0.12));

export function Wave({ wave, share }: { wave?: string; share: number }) {
  const bars = levels(wave);
  return (
    <svg viewBox={`0 0 ${STEPS * 4} 40`} preserveAspectRatio="none" aria-hidden className="block h-10 w-full">
      {bars.map((l, i) => {
        const h = Math.max(l * 38, 2.5);
        return <rect key={i} x={i * 4 + 0.6} y={20 - h / 2} width={2.6} height={h} rx={1.2} fill={i / STEPS < share ? "var(--r-light)" : "var(--r-dot)"} />;
      })}
    </svg>
  );
}

// small: for the chat, where there's less room.
export function SongCard({ id, song, small }: { id: string; song: Song; small?: boolean }) {
  const place = usePlace();
  const { now, press, seek } = usePlayer();
  const mine = now?.id === id ? now : null;
  const long = mine?.long || song.seconds || 0;
  const share = mine && long ? mine.at / long : 0;
  return (
    <div className={`rounded-2xl border border-(--r-line) bg-(--r-deep) ${small ? "p-3" : "p-4"}`} data-song>
      <div className={`flex items-center ${small ? "gap-3" : "gap-4"}`}>
        <button type="button" onClick={() => press(id, song)} aria-label={`${mine?.on ? "Pause" : "Play"} ${song.title}`} className={`grid ${small ? "size-11" : "size-14"} shrink-0 place-items-center rounded-full bg-(--r-accent) text-(--r-on-accent) transition-transform hover:scale-105 active:scale-95`}>
          {mine?.on ? <Pause className={`${small ? "size-5" : "size-6"} fill-current`} aria-hidden /> : <Play className={`ml-0.5 ${small ? "size-5" : "size-6"} fill-current`} aria-hidden />}
        </button>
        <div className="min-w-0 flex-1">
          <p className={`flex items-baseline gap-3 ${small ? "text-sm" : ""}`}>
            <span className="min-w-0 truncate font-semibold">{song.title}</span>
            <span className="ml-auto shrink-0 text-xs text-(--r-muted) tabular-nums">{mine ? (small ? clock(mine.at) : `${clock(mine.at)} / ${clock(long)}`) : long ? clock(long) : ""}</span>
          </p>
          <div className={`relative mt-1.5 ${small ? "[&_svg]:h-7" : ""}`}>
            <Wave wave={song.wave} share={share} />
            <input type="range" min={0} max={1000} value={Math.round(share * 1000)} disabled={!mine} onChange={(e) => seek(Number(e.target.value) / 1000)} aria-label={`Move through ${song.title}`} aria-valuetext={clock(mine?.at ?? 0)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default" />
          </div>
        </div>
      </div>
      {mine?.failed && <p role="alert" className="mt-3 text-sm">That song didn&apos;t load. Press play to try again.</p>}
      {song.keep && (
        <a href={songSrc(place, id, true)} className="mt-3 inline-flex min-h-9 items-center gap-2 text-sm text-(--r-muted) underline-offset-4 hover:text-(--r-text) hover:underline">
          <Download className="size-4" aria-hidden /> Keep this song
        </a>
      )}
    </div>
  );
}
