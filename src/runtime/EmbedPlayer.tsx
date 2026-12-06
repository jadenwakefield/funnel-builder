"use client";

// Draws a music or video embed and reports listening time for unlocks.
// - Uploaded audio/video files: exact seconds played (pausing and skipping don't count).
// - Spotify, SoundCloud, YouTube, Vimeo: version 1c reads their player APIs for
//   exact time. Until then, and for services without an API (Apple Music,
//   Bandcamp), the timer starts when the visitor first taps the player.

import { useEffect, useRef } from "react";
import type { Embed } from "@/lib/embeds";
import { useRuntime } from "./context";

export function EmbedPlayer({ blockId, embed, title }: { blockId: string; embed: Embed; title: string }) {
  const rt = useRuntime();
  const live = rt.mode === "live";
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const lastTime = useRef<number | null>(null);
  const { startApproxListen, addListened } = rt;

  // Tap on a cross-site iframe: the page loses focus to it. That's the only
  // signal we get from embeds we can't read.
  useEffect(() => {
    if (!live || !iframeRef.current) return;
    const onBlur = () => {
      setTimeout(() => {
        if (document.activeElement === iframeRef.current) startApproxListen(blockId);
      }, 0);
    };
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [live, blockId, startApproxListen]);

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
    <div className={`relative w-full overflow-hidden rounded-[var(--fb-radius)] ${isVideo ? "aspect-video" : ""}`}>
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
