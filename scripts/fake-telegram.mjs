// A pretend Telegram for this computer (docs/ALERTS.md), so testing never buzzes
// a real phone. Set TELEGRAM_API_URL=http://127.0.0.1:3300 in .env.local.
// Everything the builder sends is printed, and listed at http://127.0.0.1:3300.
// Open http://127.0.0.1:3300/status/403 (or 429, 500) to make sending fail that
// way, and /status/200 to make it work again.
// Run: npm run fake:telegram
import { createServer } from "node:http";

const sent = [];
let status = 200;
const why = { 403: "Forbidden: bot was blocked by the user", 429: "Too Many Requests: retry after 5" };

createServer(async (req, res) => {
  const answer = (code, body) => res.writeHead(code, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body, null, 2));
  const set = req.url.match(/^\/status\/(\d{3})$/);
  if (set) return answer(200, { status: (status = Number(set[1])) });
  const method = req.url.match(/^\/bot[^/]+\/(\w+)$/)?.[1];
  if (!method) return answer(200, sent);
  let raw = "";
  for await (const part of req) raw += part;
  const body = JSON.parse(raw || "{}");
  if (method === "getMe") return answer(200, { ok: true, result: { id: 1, is_bot: true, username: "pretend_fans_bot" } });
  if (method !== "sendMessage") return answer(200, { ok: true, result: true });
  if (status !== 200) return answer(status, { ok: false, error_code: status, description: why[status] ?? "Failed" });
  sent.push(body);
  console.log(`\nTo chat ${body.chat_id}:\n${body.text}`);
  answer(200, { ok: true, result: { message_id: sent.length } });
}).listen(3300, "127.0.0.1", () => console.log("Pretend Telegram on http://127.0.0.1:3300"));
