"use client";

// Draws a music or video embed and reports listening time for unlocks.
// - Uploaded audio/video files: exact seconds played (pausing and skipping don't count).
// - YouTube: exact seconds watched, read from YouTube's player API.
// - Spotify, SoundCloud, Vimeo: version 1c reads their player APIs. Until then,
//   and for services without an API (Apple Music, Bandcamp), the timer starts
//   when the visitor first taps the player. YouTube falls back to that too if
//   its API can't load.

import { Play } from "lucide-react";
import { useEffect, useRef } from "react";
import { onCoverError } from "@/blocks/shared";
import { youtubeCover, type Embed } from "@/lib/embeds";
import { useRuntime } from "./context";
import { loadYouTubeApi, YT_PLAYING } from "./youtube";

export function EmbedPlayer({ blockId, embed, title }: { blockId: string; embed: Embed; title: string }) {
  const rt = useRuntime();
  const live = rt.mode === "live";
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const lastTime = useRef<number | null>(null);
  const { startApproxListen, addListened } = rt;
  // True once YouTube's API reports real time; the first-tap guess then stops.
  const exact = useRef(false);

  // Tap on a cross-site iframe: the page loses focus to it. That's the only
  // signal we get from embeds we can't read.
  useEffect(() => {
    if (!live || !iframeRef.current) return;
    const onBlur = () => {
      setTimeout(() => {
        if (!exact.current && document.activeElement === iframeRef.current) startApproxListen(blockId);
      }, 0);
    };
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [live, blockId, startApproxListen]);

  // YouTube: read the player every quarter second and count only small forward
  // steps while it's playing (pausing stops the count, skipping ahead doesn't count).
  const isYouTube = embed.provider === "youtube";
  useEffect(() => {
    if (!live || !isYouTube || !iframeRef.current) return;
    const el = iframeRef.current;
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    loadYouTubeApi()
      .then((YT) => {
        if (stopped) return;
        const player = new YT.Player(el, {});
        exact.current = true;
        let last: number | null = null;
        timer = setInterval(() => {
          const state = player.getPlayerState?.();
          const t = player.getCurrentTime?.();
          if (state !== YT_PLAYING || typeof t !== "number") {
            last = null;
            return;
          }
          if (last !== null && t > last && t - last < 1.5) addListened(blockId, t - last);
          last = t;
        }, 250);
      })
      .catch(() => {
        exact.current = false; // the first-tap timer takes over
      });
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
  }, [live, isYouTube, blockId, addListened]);

  const onTimeUpdate = (e: React.SyntheticEvent<HTMLMediaElement>) => {
    const t = e.currentTarget.currentTime;
    const prev = lastTime.current;
    lastTime.current = t;
    // Only count small forward steps: normal playback, not seeking.
    if (live && prev !== null && t > prev && t - prev < 1.5) addListened(blockId, t - prev);
  };
  const resetClock = () => {
    lastTime.current = null;
  };

  // The editor only needs to show where the player is. A cover is instant, stays
  // sharp when zoomed, and a page full of videos doesn't load a page full of players.
  const cover = youtubeCover(embed.src);
  if (!live && (rt.still || cover)) return <Still embed={embed} title={title} cover={cover} />;

  if (embed.provider === "audio") {
    return (
      <audio
        controls
        preload="metadata"
        src={embed.src}
        className="w-full"
        onTimeUpdate={onTimeUpdate}
        onSeeking={resetClock}
        onPause={resetClock}
      >
        <track kind="captions" />
      </audio>
    );
  }
  if (embed.provider === "mp4") {
    return (
      <video
        controls
        playsInline
        preload="metadata"
        src={embed.src}
        className="aspect-video w-full rounded-[var(--fb-radius)] bg-black"
        onTimeUpdate={onTimeUpdate}
        onSeeking={resetClock}
        onPause={resetClock}
      />
    );
  }

  const isVideo = embed.height === 0;
  return (
    <div
      className={`relative w-full overflow-hidden rounded-[var(--fb-radius)] ${
        isVideo
          ? "aspect-video bg-black ring-1 ring-[color-mix(in_srgb,var(--fb-text)_14%,transparent)] shadow-[0_24px_60px_-24px_color-mix(in_srgb,var(--fb-accent)_45%,transparent)]"
          : ""
      }`}
    >
      <iframe
        ref={iframeRef}
        src={embed.src}
        title={title}
        loading="lazy"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        // In the editor a click should select the block, not play the song.
        className={`${isVideo ? "absolute inset-0 h-full" : ""} w-full border-0 ${live ? "" : "pointer-events-none"}`}
        style={isVideo ? undefined : { height: embed.height }}
      />
    </div>
  );
}

function Still({ embed, title, cover }: { embed: Embed; title: string; cover: string }) {
  if (embed.height > 0 || embed.provider === "audio") {
    return (
      <div className="flex w-full items-center gap-4 rounded-[var(--fb-radius)] bg-[var(--fb-surface)] p-4" style={{ minHeight: Math.min(embed.height || 80, 160) }}>
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[var(--fb-accent)] text-[var(--fb-accent-text)]">
          <Play className="size-5 translate-x-px fill-current" aria-hidden />
        </span>
        <span className="min-w-0 truncate font-semibold">{title}</span>
      </div>
    );
  }
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-[var(--fb-radius)] bg-black shadow-[0_24px_60px_-24px_color-mix(in_srgb,var(--fb-accent)_45%,transparent)] ring-1 ring-[color-mix(in_srgb,var(--fb-text)_14%,transparent)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own cover */}
      {cover && <img src={cover} onError={onCoverError} alt="" loading="lazy" draggable={false} className="absolute inset-0 size-full object-cover" />}
      <span className="absolute inset-0 grid place-items-center">
        <span className="grid size-16 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/25 backdrop-blur-sm">
          <Play className="size-6 translate-x-0.5 fill-current" aria-hidden />
        </span>
      </span>
    </div>
  );
}
