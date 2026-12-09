// Small helpers for the email a fan types in. Nothing here leaves their device.

const COMMON = [
  "gmail.com",
  "hotmail.com",
  "outlook.com",
  "yahoo.com",
  "icloud.com",
  "live.com",
  "me.com",
  "mac.com",
  "googlemail.com",
  "msn.com",
  "aol.com",
  "ymail.com",
  "protonmail.com",
  "proton.me",
  "bigpond.com",
  "optusnet.com.au",
  "hotmail.com.au",
  "yahoo.com.au",
  "outlook.com.au",
  "live.com.au",
];

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// "sam@gmial.con" → "sam@gmail.com". Null when it looks fine or we can't tell.
export function suggestEmail(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const user = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  if (!domain || COMMON.includes(domain)) return null;
  let best: string | null = null;
  // Only small slips, and fewer on short domains ("x.com" is not "me.com").
  let bestD = Math.min(3, Math.floor(domain.length / 4) + 1);
  for (const c of COMMON) {
    const d = distance(domain, c);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best ? `${user}@${best}` : null;
}

// Where to read the email, for the big providers. Null for everyone else.
export function mailApp(email: string): { name: string; url: string } | null {
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  if (/^(gmail|googlemail)\.com$/.test(domain)) return { name: "Gmail", url: "https://mail.google.com/mail/u/0/#inbox" };
  if (/^(hotmail|outlook|live|msn)\.com(\.au)?$/.test(domain)) return { name: "Outlook", url: "https://outlook.live.com/mail/" };
  if (/^yahoo\.com(\.au)?$/.test(domain)) return { name: "Yahoo Mail", url: "https://mail.yahoo.com/" };
  if (/^(icloud|me|mac)\.com$/.test(domain)) return { name: "iCloud Mail", url: "https://www.icloud.com/mail" };
  return null;
}
