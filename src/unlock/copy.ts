// Words shared by the page (what the fan reads) and the server (what's saved
// as their consent), so the saved wording is always what they saw.
// Single opt-in under the Spam Act 2003: the button press under this line is
// the yes.
export function consentText(artist: string, hasGift: boolean): string {
  return `By ${hasGift ? "unlocking" : "joining"}, you agree to get emails from ${artist}. You can unsubscribe any time.`;
}

export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export type ListenCopy = { promise: string; reward: string | null; heading: string; button: string; busy: string };

// The listen page's words, for a page with a free download, a free physical
// item, or nothing free at all.
export function listenCopy(p: { artist: string; seconds: number; gift: string | null; item: string | null }): ListenCopy {
  const start = `Press play. Listen for ${p.seconds} seconds`;
  if (p.gift) return { promise: `${start} and your free gift unlocks:`, reward: p.gift, heading: "Enter your email to unlock your free gift", button: "Unlock my gift", busy: "Unlocking…" };
  if (p.item) return { promise: `${start} to unlock a free item, you just cover shipping:`, reward: p.item, heading: "Enter your email to unlock it", button: "Unlock it", busy: "Unlocking…" };
  return { promise: `${start}, then join the list to hear new music from ${p.artist} first.`, reward: null, heading: "Enter your email to join the list", button: "Join the list", busy: "Joining…" };
}
