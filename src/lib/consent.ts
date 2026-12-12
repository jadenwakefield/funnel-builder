// The consent line under a form's button, and the fan details rules.
// Shared by the page (what the fan reads) and the server (what gets saved),
// so the saved wording is always what the fan saw.

import type { Props } from "@/lib/types";

const str = (v: unknown) => (typeof v === "string" ? v : "");

export const CONSENT = "By joining, you agree to get emails from us. You can unsubscribe any time.";
const PHONE_LINE = "If you add your mobile, you agree to get texts too.";

// Forms made when there was a tick box have its wording ("Yes, email me…"),
// which reads wrong under a button, so they get the default line. When the
// form asks for a mobile and the wording doesn't mention texts, a line about
// texts is added (Spam Act 2003 covers texts as well as emails).
export function consentLine(p: Props): string {
  const t = str(p.consentText).trim();
  const base = !t || /^yes\b/i.test(t) ? CONSENT : t;
  return p.askPhone && !/\b(texts?|sms)\b/i.test(base) ? `${base} ${PHONE_LINE}` : base;
}

export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// "0400 123 456", "+61 (400) 123-456" → "0400123456", "+61400123456".
// Returns "" for empty and null for something that isn't a phone number.
export function cleanPhone(v: string): string | null {
  const t = v.trim();
  if (!t) return "";
  if (!/^[+\d\s().-]+$/.test(t)) return null;
  const out = (t.startsWith("+") ? "+" : "") + t.replace(/\D/g, "");
  return /^\+?\d{8,15}$/.test(out) ? out : null;
}
