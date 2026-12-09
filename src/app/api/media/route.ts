import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";

// Photo upload from the editor. The browser has already shrunk the photo.
// The file goes into the signed-in artist's own folder ("<user id>/<random>.jpg");
// the folder comes from the session, never from the browser, and storage RLS
// (migration 0002) refuses any other folder anyway.

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES: Record<string, { ext: string; magic: (b: Uint8Array) => boolean }> = {
  "image/jpeg": { ext: "jpg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: "png", magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  "image/gif": { ext: "gif", magic: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 },
  "image/webp": { ext: "webp", magic: (b) => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP" },
};

const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Sign in to upload photos.", 401);

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return fail("That upload didn't come through. Try again.");
  }
  if (!(file instanceof File) || file.size === 0) return fail("Pick a photo to upload.");
  if (file.size > MAX_BYTES) return fail("That photo is over 10 MB. Try a smaller one.");

  const kind = TYPES[file.type];
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Check the file really is the image type it says it is.
  if (!kind || !kind.magic(bytes)) return fail("Photos only: JPG, PNG, WebP or GIF.");

  const path = `${user.id}/${randomUUID()}.${kind.ext}`;
  const { error } = await supabase.storage.from("media").upload(path, bytes, { contentType: file.type, cacheControl: "31536000" });
  if (error) return fail("Couldn't save that photo. Try again.", 500);

  const { data } = supabase.storage.from("media").getPublicUrl(path);
  return Response.json({ url: data.publicUrl });
}
