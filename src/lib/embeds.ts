// Turns a pasted link or embed code into a player we build ourselves.
// We never put pasted HTML on a page: we read the service and track out of it,
// then make our own iframe from an allow-list. Unknown services are refused.

export type Provider = "spotify" | "soundcloud" | "youtube" | "vimeo" | "apple" | "bandcamp" | "audio" | "mp4";

export type Embed = {
  provider: Provider;
  src: string;
  height: number; // iframe height in px (0 for audio/mp4/video, which size themselves)
  exactTiming: boolean; // can we read real listening time? (SPEC section 4)
};

export const PROVIDER_NAMES: Record<Provider, string> = {
  spotify: "Spotify",
  soundcloud: "SoundCloud",
  youtube: "YouTube",
  vimeo: "Vimeo",
  apple: "Apple Music",
  bandcamp: "Bandcamp",
  audio: "Audio file",
  mp4: "Video file",
};

function srcFromEmbedCode(input: string): string {
  const m = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(input);
  return (m ? m[1] : input).trim().replace(/&amp;/g, "&");
}

function asUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

// YouTube's own cover for a player we made. Not every video has the full-size
// one: see onCoverError in src/blocks/shared.
export function youtubeCover(src: string): string {
  const m = /youtube-nocookie\.com\/embed\/([\w-]+)/.exec(src);
  return m ? `https://i.ytimg.com/vi/${m[1]}/maxresdefault.jpg` : "";
}

function youtubeId(u: URL): string | null {
  const host = u.hostname.replace(/^www\.|^m\./, "");
  if (host === "youtu.be") return u.pathname.slice(1) || null;
  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    if (u.searchParams.get("v")) return u.searchParams.get("v");
    const m = /^\/(embed|shorts|live)\/([\w-]+)/.exec(u.pathname);
    if (m) return m[2];
  }
  return null;
}

export function parseEmbed(input: string): Embed | null {
  if (!input?.trim()) return null;
  const u = asUrl(srcFromEmbedCode(input));
  if (!u) return null;
  const host = u.hostname.replace(/^www\./, "");
  const path = u.pathname;

  if (host === "open.spotify.com") {
    const m = /^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/.exec(path);
    if (!m) return null;
    return {
      provider: "spotify",
      src: `https://open.spotify.com/embed/${m[1]}/${m[2]}`,
      height: m[1] === "track" || m[1] === "episode" ? 152 : 352,
      exactTiming: true,
    };
  }

  if (host === "soundcloud.com" || host === "on.soundcloud.com" || host === "m.soundcloud.com") {
    return {
      provider: "soundcloud",
      src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(u.toString())}&visual=false&show_comments=false`,
      height: 166,
      exactTiming: true,
    };
  }
  if (host === "w.soundcloud.com" && u.searchParams.get("url")) {
    const track = u.searchParams.get("url")!;
    return {
      provider: "soundcloud",
      src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(track)}&visual=false&show_comments=false`,
      height: 166,
      exactTiming: true,
    };
  }

  const yt = youtubeId(u);
  if (yt && /^[\w-]{6,20}$/.test(yt)) {
    // enablejsapi: lets us read watching time. playsinline: plays in the page on
    // iPhones instead of jumping to full screen. rel=0: suggestions from the same channel only.
    return { provider: "youtube", src: `https://www.youtube-nocookie.com/embed/${yt}?enablejsapi=1&playsinline=1&rel=0`, height: 0, exactTiming: true };
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const m = /(\d{6,12})/.exec(path);
    if (!m) return null;
    return { provider: "vimeo", src: `https://player.vimeo.com/video/${m[1]}`, height: 0, exactTiming: true };
  }

  if (host === "music.apple.com" || host === "embed.music.apple.com") {
    const isSong = u.searchParams.has("i") || /\/song\//.test(path);
    return {
      provider: "apple",
      src: `https://embed.music.apple.com${path}${u.search}`,
      height: isSong ? 175 : 450,
      exactTiming: false,
    };
  }

  if (host === "bandcamp.com" && path.startsWith("/EmbeddedPlayer/")) {
    return { provider: "bandcamp", src: `https://bandcamp.com${path}`, height: 120, exactTiming: false };
  }

  if (/\.(mp3|m4a|aac|wav|ogg)$/i.test(path)) {
    return { provider: "audio", src: u.toString(), height: 0, exactTiming: true };
  }
  if (/\.(mp4|webm|mov)$/i.test(path)) {
    return { provider: "mp4", src: u.toString(), height: 0, exactTiming: true };
  }
  return null;
}
