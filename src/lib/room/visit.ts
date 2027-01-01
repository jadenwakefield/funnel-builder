import "server-only";
import { cookies } from "next/headers";
import { artistHere, cookieFor, roomAt, visitorFrom, type Room, type Visitor, type Who } from "./run";

// Who sent this request to Side Stage? `as: "artist"` only says which of their
// sign-ins to look at: what they are still comes from the sign-in itself.

export type Asked = { kind: "artist"; who: Who } | { kind: "fan"; room: Room; visitor: Visitor | null; who: Who | null } | null;

export async function whoAsks(from: { as?: unknown; room?: unknown }): Promise<Asked> {
  if (from.as === "artist") {
    const artist = await artistHere();
    return artist ? { kind: "artist", who: { artist, member: null } } : null;
  }
  const room = typeof from.room === "string" ? await roomAt(from.room) : null;
  if (!room) return null;
  const visitor = await visitorFrom(room.artist_id, (await cookies()).get(cookieFor(room.artist_id))?.value);
  return { kind: "fan", room, visitor, who: visitor?.member ? { artist: room.artist_id, member: visitor.member } : null };
}

// Only the room's own page may change things in it, not a page somewhere else.
export function fromHere(request: Request): boolean {
  try {
    return new URL(request.headers.get("origin") ?? "").host === request.headers.get("host");
  } catch {
    return false;
  }
}
