// Shrinks a photo in the browser before upload, so pages load fast on phones.
// Longest side 2000px. Photos become JPEG; images that may be see-through
// (PNG, WebP, like a logo) become WebP so the see-through parts stay.
// GIFs are sent as they are, so animation isn't lost.

const MAX_SIDE = 2000;

export async function shrinkImage(file: File): Promise<File> {
  if (file.type === "image/gif") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Couldn't read that photo. Try a JPG or PNG.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't read that photo. Try a JPG or PNG.");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const seeThrough = file.type === "image/png" || file.type === "image/webp";
  const type = seeThrough ? "image/webp" : "image/jpeg";
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.86));
  if (!blob) throw new Error("Couldn't shrink that photo. Try another one.");
  // Some browsers can't make WebP and hand back a PNG instead; that's fine.
  const out = blob.type || type;
  const ext = out === "image/webp" ? "webp" : out === "image/png" ? "png" : "jpg";
  // Never send a bigger file than they picked.
  if (blob.size >= file.size && scale === 1 && file.type === out) return file;
  return new File([blob], `photo.${ext}`, { type: out });
}
