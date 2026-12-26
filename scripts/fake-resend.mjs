// A pretend Resend for this computer (docs/INBOX.md): lets you be a fan writing
// to an artist. Set RESEND_RECEIVE_URL=http://127.0.0.1:3400 in .env.local.
// Send one by posting JSON to http://127.0.0.1:3400/write, for example:
//   {"from": "Sam <sam@fan.test>", "to": "jaden@funnel.test", "subject": "Re: Hi", "text": "Love it"}
// Any field of Resend's own email can be given too: headers, attachments, authentication.
// It then tells the builder, signed, the way Resend does.
// Run: npm run fake:resend
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PORT = 3400;
const BUILDER = process.env.BUILDER ?? "http://localhost:3100";
const SECRET = "dGVzdC1pbmJveA=="; // TEST_SECRET in src/lib/mail/inbox.ts
const mail = new Map();

export function signed(body) {
  const id = `msg_${randomUUID()}`;
  const at = String(Math.floor(Date.now() / 1000));
  return { "content-type": "application/json", "svix-id": id, "svix-timestamp": at, "svix-signature": `v1,${createHmac("sha256", Buffer.from(SECRET, "base64")).update(`${id}.${at}.${body}`).digest("base64")}` };
}

createServer(async (req, res) => {
  const answer = (code, body) => res.writeHead(code, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body, null, 2));
  let raw = "";
  for await (const part of req) raw += part;
  if (req.method === "POST" && req.url === "/write") {
    const m = JSON.parse(raw);
    const id = randomUUID();
    const bare = /<([^>]+)>/.exec(m.from)?.[1] ?? m.from;
    const email = { object: "email", id, to: [m.to].flat(), cc: [], bcc: [], from: bare, subject: "", html: null, text: null, message_id: `<${id}@fan.test>`, attachments: [], authentication: { spf: "pass", dkim: "pass", dmarc: "pass" }, ...m, from: bare, headers: { from: m.from, ...m.headers } };
    email.to = [m.to].flat();
    mail.set(id, email);
    const body = JSON.stringify({ type: "email.received", created_at: new Date().toISOString(), data: { email_id: id, from: bare, to: email.to, cc: email.cc, bcc: [], message_id: email.message_id, subject: email.subject } });
    const said = await fetch(`${BUILDER}/api/email/webhook`, { method: "POST", headers: signed(body), body });
    return answer(200, { id, builder: said.status });
  }
  const [, id, file] = req.url.match(/^\/emails\/receiving\/([\w-]+)(?:\/attachments\/([\w-]+))?$/) ?? [];
  if (req.url.startsWith("/file/")) return res.writeHead(200, { "content-type": "text/plain" }).end("A pretend file.");
  const found = mail.get(id);
  if (!found) return answer(404, { name: "not_found", message: "Email not found" });
  if (!file) return answer(200, found);
  const f = found.attachments.find((a) => a.id === file);
  return f ? answer(200, { ...f, object: "attachment", download_url: `http://127.0.0.1:${PORT}/file/${file}` }) : answer(404, { name: "not_found" });
}).listen(PORT, "127.0.0.1", () => console.log(`Pretend Resend on http://127.0.0.1:${PORT}, telling ${BUILDER}`));
