"use client";

import { MAX_SONG } from "@/lib/room/room";
import { call, type Answer } from "./api";

// Gets a song from the artist's computer into the room: reads its length and shape
// here, then sends the file straight to storage (src/lib/room/run.ts, songSlot).

const WAVE = 64;

// How loud it is along the way, from the file itself. Read at a low quality, so a
// long song doesn't fill the computer's memory. If the browser can't read it the
// song still goes up, with a flat line.
async function shapeOf(file: File): Promise<{ seconds: number | null; wave: string | null }> {
  try {
    const sound = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await file.arrayBuffer());
    const data = sound.getChannelData(0);
    const step = Math.floor(data.length / WAVE);
    if (step < 1) return { seconds: null, wave: null };
    const loud = Array.from({ length: WAVE }, (_, i) => {
      let sum = 0;
      for (let j = i * step; j < (i + 1) * step; j++) sum += data[j] * data[j];
      return Math.sqrt(sum / step);
    });
    const top = Math.max(...loud) || 1;
    return { seconds: Math.round(sound.duration), wave: loud.map((l) => Math.round((l / top) * 35).toString(36)).join("") };
  } catch {
    return { seconds: null, wave: null };
  }
}

const typeOf = (f: File) => (/\.mp3$/i.test(f.name) ? "audio/mpeg" : /\.m4a$/i.test(f.name) ? "audio/mp4" : f.type);

function put(url: string, file: File, type: string, onShare: (share: number) => void): Promise<boolean> {
  return new Promise((done) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("content-type", type);
    x.setRequestHeader("cache-control", "max-age=31536000");
    x.upload.onprogress = (e) => e.lengthComputable && onShare(e.loaded / e.total);
    x.onload = () => done(x.status >= 200 && x.status < 300);
    x.onerror = x.ontimeout = x.onabort = () => done(false);
    x.send(file);
  });
}

export type Dropped = { path: string; seconds: number | null; wave: string | null };

export async function dropSong(file: File, onShare: (share: number) => void): Promise<Answer<Dropped>> {
  const no = (error: string): Answer<Dropped> => ({ ok: false, error, status: 0 });
  const type = typeOf(file);
  if (!/^audio\/(mpeg|mp3|mp4|m4a|x-m4a)$/.test(type)) return no("Songs can be MP3 or M4A. Save this one as an MP3 and try again.");
  if (file.size > MAX_SONG) return no("That song is over 30 MB. Save it as an MP3 and try again.");
  const [shape, slot] = await Promise.all([shapeOf(file), call<{ path: string; url: string; type: string }>({ as: "artist" }, "slot", { type, size: file.size })]);
  if (!slot.ok) return slot;
  if (!(await put(slot.data.url, file, slot.data.type, onShare))) return no("That song didn't go up. Check your internet and try again.");
  return { ok: true, data: { path: slot.data.path, ...shape } };
}
