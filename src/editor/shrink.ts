// Shrinks a photo in the browser before upload, so pages load fast on phones.
// Longest side 2000px. Photos become JPEG; images that may be see-through
// (PNG, WebP, like a logo) become WebP so the see-through parts stay.
// GIFs are sent as they are, so animation isn't lost.

// For an email: 480px, cut to a square, always JPEG (Outlook can't show WebP).

const MAX_SIDE = 2000;
const EMAIL_SIDE = 480;

export async function shrinkImage(file: File, forEmail = false): Promise<File> {
  if (file.type === "image/gif" && !forEmail) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Couldn't read that photo. Try a JPG or PNG.");
  }
  const square = Math.min(bitmap.width, bitmap.height);
  const scale = forEmail ? Math.min(1, EMAIL_SIDE / square) : Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round((forEmail ? square : bitmap.width) * scale);
  const h = Math.round((forEmail ? square : bitmap.height) * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't read that photo. Try a JPG or PNG.");
  if (forEmail) {
    ctx.fillStyle = "#ffffff"; // behind see-through parts, which JPEG can't keep
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, (bitmap.width - square) / 2, (bitmap.height - square) / 2, square, square, 0, 0, w, h);
  } else {
    ctx.drawImage(bitmap, 0, 0, w, h);
  }
  bitmap.close();

  const seeThrough = !forEmail && file.type === "image/png" || file.type === "image/webp";
  const type = seeThrough ? "image/webp" : "image/jpeg";
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.86));
  if (!blob) throw new Error("Couldn't shrink that photo. Try another one.");
  // Some browsers can't make WebP and hand back a PNG instead; that's fine.
  const out = blob.type || type;
  const ext = out === "image/webp" ? "webp" : out === "image/png" ? "png" : "jpg";
  // Never send a bigger file than they picked.
  if (!forEmail && blob.size >= file.size && scale === 1 && file.type === out) return file;
  return new File([blob], `photo.${ext}`, { type: out });
}
