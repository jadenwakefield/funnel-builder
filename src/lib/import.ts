// Reads a list of fans out of a spreadsheet saved as CSV (Mailchimp, Kit,
// Excel, Google Sheets, or this builder's own download), or pasted addresses.
// Pure, and runs in the artist's browser.

export type ImportRow = { email: string; name: string; city: string };
export type ReadList = {
  rows: ImportRow[];
  doubles: number;
  broken: string[]; // what was there instead of an address
  left: number; // the file itself says they unsubscribed or bounced
};

const EMAIL = /^[^@\s<>",;:()]+@[^@\s<>",;:()]+\.[^@\s<>",;:().]{2,}$/;

// The one address in something pasted from a chat ("yeah it's sam@example.com!").
// Null when there's none, or more than one to choose from.
export function findEmail(text: string): string | null {
  const found = (text.match(/[^\s<>",;:()]+@[^\s<>",;:()]+/g) ?? [])
    .map((e) => e.replace(/^['.]+|['.!?]+$/g, "").toLowerCase())
    .filter((e) => EMAIL.test(e) && !e.includes("..") && e.length <= 254);
  const one = new Set(found);
  return one.size === 1 ? found[0] : null;
}

// Rows of cells. Handles quotes, commas inside quotes, and files that use ; or tabs.
export function readCells(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const top = t.split("\n").slice(0, 5).join("\n").replace(/"[^"]*"/g, "");
  const count = (c: string) => top.split(c).length - 1;
  const sep = [",", ";", "\t"].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (t[i + 1] === '"') cell += t[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (c === sep || c === "\n") {
      row.push(cell.trim());
      cell = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some(Boolean));
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const NO = /^(|no|n|false|0)$/i;

export function readList(text: string): ReadList {
  const cells = readCells(text);
  const out: ReadList = { rows: [], doubles: 0, broken: [], left: 0 };
  if (!cells.length) return out;

  const head = cells[0].map(plain);
  const hasHead = !cells[0].some((c) => c.includes("@"));
  const col = (...names: string[]) => (hasHead ? names.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1 : -1);
  const people = hasHead ? cells.slice(1) : cells;
  // The address column: by its name, or the one with the most addresses in it.
  const width = Math.max(...cells.map((r) => r.length));
  const most = Array.from({ length: width }, (_, i) => people.filter((r) => (r[i] ?? "").includes("@")).length);
  const named = col("email", "emailaddress", "subscriberemail", "emails", "mail");
  const at = named >= 0 && most[named] > 0 ? named : most.indexOf(Math.max(...most));
  const first = col("firstname", "first", "fname", "givenname");
  const whole = first >= 0 ? first : col("name", "fullname", "subscribername", "contactname");
  const city = col("city", "town", "suburb");
  const status = col("status", "state", "subscriptionstatus", "emailmarketingstatus", "subscriberstatus");
  const still = col("subscribed"); // this builder's own download: "Yes" or "No (unsubscribed)"
  const gone = col("unsubscribed", "unsubscribedat", "unsubscribedate", "unsubtime", "optedout");

  const seen = new Set<string>();
  for (const r of people) {
    // Pasted addresses can look like: Sam <sam@example.com>
    const raw = r[at] ?? "";
    const email = (/<([^<>]+@[^<>]+)>/.exec(raw)?.[1] ?? raw).trim().replace(/^mailto:/i, "").toLowerCase();
    if (!email) continue;
    if (!EMAIL.test(email) || email.includes("..") || email.length > 254) {
      out.broken.push(raw.slice(0, 80));
      continue;
    }
    if (seen.has(email)) {
      out.doubles++;
      continue;
    }
    seen.add(email);
    if ((status >= 0 && /unsub|clean|bounc|complain|cancel|inactive|spam/i.test(r[status] ?? "")) || (gone >= 0 && !NO.test(r[gone] ?? "")) || (still >= 0 && /^(no|false|0)\b/i.test(r[still] ?? ""))) {
      out.left++;
      continue;
    }
    const name = whole >= 0 ? (r[whole] ?? "") : "";
    out.rows.push({ email, name: (whole === first ? name : name.split(/\s+/)[0]).slice(0, 80), city: city >= 0 ? (r[city] ?? "").slice(0, 80) : "" });
  }
  return out;
}

// A spreadsheet file's words. Older Excel files aren't UTF-8.
export function decodeFile(bytes: Uint8Array): string | null {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return null; // .xlsx or .numbers: a zip, not text
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return null; // .xls
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
