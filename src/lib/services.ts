// Works out which service a link belongs to, so a pasted link gets its proper
// name, colour and verb without the artist typing any of it.

export type Service = { name: string; verb: string; colour: string };

const SERVICES: { hosts: string[]; service: Service }[] = [
  { hosts: ["open.spotify.com", "spotify.link", "spotify.com"], service: { name: "Spotify", verb: "Play", colour: "#1ed760" } },
  { hosts: ["music.apple.com", "itunes.apple.com"], service: { name: "Apple Music", verb: "Play", colour: "#fa4059" } },
  { hosts: ["music.youtube.com"], service: { name: "YouTube Music", verb: "Play", colour: "#ff3d3d" } },
  { hosts: ["youtube.com", "youtu.be"], service: { name: "YouTube", verb: "Watch", colour: "#ff3d3d" } },
  { hosts: ["music.amazon.com", "music.amazon.com.au", "music.amazon.co.uk", "amazon.com"], service: { name: "Amazon Music", verb: "Play", colour: "#25d1da" } },
  { hosts: ["tidal.com", "listen.tidal.com"], service: { name: "TIDAL", verb: "Play", colour: "#e5e5e5" } },
  { hosts: ["deezer.com", "deezer.page.link", "link.deezer.com"], service: { name: "Deezer", verb: "Play", colour: "#a238ff" } },
  { hosts: ["soundcloud.com", "on.soundcloud.com"], service: { name: "SoundCloud", verb: "Play", colour: "#ff6a22" } },
  { hosts: ["bandcamp.com"], service: { name: "Bandcamp", verb: "Buy", colour: "#1da0c3" } },
  { hosts: ["instagram.com"], service: { name: "Instagram", verb: "Follow", colour: "#e1467c" } },
  { hosts: ["tiktok.com"], service: { name: "TikTok", verb: "Follow", colour: "#25f4ee" } },
  { hosts: ["facebook.com", "fb.com"], service: { name: "Facebook", verb: "Follow", colour: "#4a90ff" } },
  { hosts: ["x.com", "twitter.com"], service: { name: "X", verb: "Follow", colour: "#e5e5e5" } },
  { hosts: ["threads.net", "threads.com"], service: { name: "Threads", verb: "Follow", colour: "#e5e5e5" } },
  { hosts: ["discord.gg", "discord.com"], service: { name: "Discord", verb: "Join", colour: "#7983ff" } },
  { hosts: ["patreon.com"], service: { name: "Patreon", verb: "Join", colour: "#ff5a4d" } },
];

const parse = (link: string): URL | null => {
  try {
    const u = new URL(link.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
};

// The service a link opens. An unknown site gets its own address as the name.
// Null if it isn't a full web link.
export function serviceOf(link: string): Service | null {
  const u = parse(link);
  if (!u || !u.hostname.includes(".")) return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  // The most exact address wins: music.youtube.com before youtube.com.
  let best: { length: number; service: Service } | null = null;
  for (const s of SERVICES) {
    for (const h of s.hosts) {
      if ((host === h || host.endsWith(`.${h}`)) && h.length > (best?.length ?? 0)) best = { length: h.length, service: s.service };
    }
  }
  return best?.service ?? { name: host, verb: "Open", colour: "" };
}
