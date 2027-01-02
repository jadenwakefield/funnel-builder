import { songUrl } from "@/lib/room/run";
import { whoAsks } from "@/lib/room/visit";
import { isId } from "@/lib/surveys/survey";

// Plays a song that's in Side Stage: checks they're in the room, then sends them to
// a private address for it that stops working in a few hours.
export async function GET(request: Request, { params }: RouteContext<"/api/room/song/[id]">) {
  const { id } = await params;
  const q = new URL(request.url).searchParams;
  const from = isId(id) ? await whoAsks({ as: q.get("as"), room: q.get("room") }) : null;
  const url = from?.who ? await songUrl(from.who, id, q.get("keep") === "1") : null;
  return url ? new Response(null, { status: 302, headers: { location: url, "cache-control": "private, no-store" } }) : new Response("Not found", { status: 404 });
}
