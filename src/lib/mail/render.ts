// Turns an artist's words into an email (HTML and plain text). Pure, and used by
// both the server that sends it and the preview, so the preview is the email.
// Same small markdown as Text blocks: blank line = new paragraph, **bold**,
// *italic*, [words](https://link). Everything is escaped first.

export type Mail = {
  subject: string;
  body: string;
  buttonLabel?: string;
  buttonUrl?: string;
};
export type Sender = { fromName: string; replyTo: string; address?: string };
export type Reader = { name: string | null; unsubscribeUrl: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const isWeb = (u: string) => /^https?:\/\/[^\s"'<>]+$/i.test(u);

// A fan types their own name, and anyone can type somebody else's email. So a
// "name" that could carry a link or a message is treated as no name at all.
export function safeName(name: string | null | undefined): string {
  const n = (name ?? "").trim().replace(/\s+/g, " ");
  return n.length <= 40 && /^[\p{L}\p{M}][\p{L}\p{M}'’ .-]*$/u.test(n) && !/\.\p{L}/u.test(n) && n.split(" ").length <= 4 ? n : "";
}

// {name} becomes the fan's name. With no name: "Hi {name}," → "Hi there,",
// "Thanks, {name}!" → "Thanks!", "{name}, it's out" → "It's out".
export function fillName(text: string, name: string | null | undefined): string {
  const n = safeName(name);
  if (n) return text.replace(/\{name\}/gi, () => n);
  return text
    .replace(/\b(hi|hey|hello|hiya|yo)(,?)[ \t]+\{name\}/gi, "$1$2 there")
    .replace(/,?[ \t]*\{name\}(?=[ \t]*(?:[.!?]|$))/gim, "")
    .replace(/(^|\n)\{name\},?[ \t]*(\p{L}?)/giu, (_, start: string, c: string) => start + c.toUpperCase())
    .replace(/\{name\},?[ \t]*/gi, "");
}

export const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, " ").trim();

// Why an email isn't ready to send, or null if it is.
export function whatsWrong(mail: Mail): string | null {
  if (!mail.subject.trim()) return "Add a subject first.";
  if (!mail.body.replace(/^\s*(hi|hey|hello)\s*\{name\},?/i, "").trim()) return "Write something in your email first.";
  const odd = `${mail.subject} ${mail.body}`.match(/\{(?!name\})[^{}\n]{1,30}\}/i);
  if (odd) return `Fans would see "${odd[0]}" as it is. Only {name} is filled in.`;
  const label = !!mail.buttonLabel?.trim();
  const url = mail.buttonUrl?.trim() ?? "";
  if (label && !isWeb(url)) return "Your button needs a full link, like https://example.com.";
  if (!label && url) return "Give your button some words, or take its link out.";
  return null;
}

const INLINE = /(\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)\s]+\)|https?:\/\/[^\s<>"')]+[^\s<>"').,!?])/g;
const LINK = /^\[([^\]]+)\]\(([^)\s]+)\)$/;

function inlineHtml(text: string): string {
  return text
    .split(INLINE)
    .map((part) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return `<strong>${esc(part.slice(2, -2))}</strong>`;
      if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return `<em>${esc(part.slice(1, -1))}</em>`;
      const link = LINK.exec(part);
      const [label, href] = link ? [link[1], link[2]] : [part, part];
      if ((link || /^https?:/i.test(part)) && isWeb(href)) return `<a href="${esc(href)}" style="color:#1d4ed8;text-decoration:underline">${esc(label)}</a>`;
      return esc(link ? label : part);
    })
    .join("");
}

function inlineText(text: string): string {
  return text
    .split(INLINE)
    .map((part) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return part.slice(2, -2);
      if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return part.slice(1, -1);
      const link = LINK.exec(part);
      return link ? (isWeb(link[2]) ? `${link[1]} (${link[2]})` : link[1]) : part;
    })
    .join("");
}

// `alert`: for our own messages to admins. Replaces the "you joined" line, and
// has no unsubscribe link, because it isn't a fan email.
export function renderMail(mail: Mail, sender: Sender, reader: Reader, alert?: string): { subject: string; html: string; text: string } {
  const subject = oneLine(fillName(mail.subject, reader.name));
  const paragraphs = fillName(mail.body, reader.name).replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const label = oneLine(mail.buttonLabel ?? "");
  const button = label && isWeb(mail.buttonUrl ?? "") ? { label, url: mail.buttonUrl! } : null;
  const why = alert ?? `You're getting this because you joined ${sender.fromName}'s list.`;
  const contact = [sender.fromName, sender.replyTo, oneLine(sender.address ?? "")].filter(Boolean).join(" · ");

  const p = (html: string) => `<p style="margin:0 0 18px">${html}</p>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:28px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px"><tr><td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:17px;line-height:1.6;color:#18181b;text-align:left;word-break:break-word">
${paragraphs.map((x) => p(x.split("\n").map(inlineHtml).join("<br>"))).join("\n")}
${button ? `<p style="margin:26px 0 30px"><a href="${esc(button.url)}" style="display:inline-block;background:#18181b;color:#ffffff;font-weight:600;text-decoration:none;padding:14px 26px;border-radius:10px">${esc(button.label)}</a></p>` : ""}
<p style="margin:34px 0 0;padding-top:18px;border-top:1px solid #e4e4e7;font-size:13px;line-height:1.5;color:#52525b">${esc(why)}${alert ? "" : `<br>${esc(contact)}<br><a href="${esc(reader.unsubscribeUrl)}" style="color:#52525b;text-decoration:underline">Unsubscribe</a>`}</p>
</td></tr></table>
</td></tr></table>
</body></html>`;

  const text = [...paragraphs.map((x) => x.split("\n").map(inlineText).join("\n")), ...(button ? [`${button.label}: ${button.url}`] : []), alert ? `--\n${why}` : `--\n${why}\n${contact}\nUnsubscribe: ${reader.unsubscribeUrl}`].join("\n\n");
  return { subject, html, text };
}
