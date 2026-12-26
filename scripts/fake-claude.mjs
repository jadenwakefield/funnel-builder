// A pretend Claude for this computer (docs/FAN-PATHS.md), so testing the AI
// writing costs nothing and sends nothing anywhere. Start the builder with
//   ANTHROPIC_BASE_URL=http://127.0.0.1:3400 ANTHROPIC_API_KEY=pretend
// It fills the first gap in each piece of words. On purpose, it also gives some
// answers the builder must throw away: a made-up number, a lost {name}, a new
// link, and a piece nobody asked for.
// http://127.0.0.1:3400 lists what it was asked. /mode/refuse, /mode/broken,
// /mode/busy, /mode/slow and /mode/ok change how it answers.
// Run: npm run fake:claude
import { createServer } from "node:http";

const asked = [];
let mode = "ok";

const FILLED = "It started in my bedroom, late at night.";
const rewrite = ({ id, text }, i) => {
  if (i === 1) return { id, text: `${text} 4,000,000 streams.` };
  if (i === 3) return { id, text: text.includes("{name}") ? text.replace("{name}", "friend") : `${text} https://made-up.test` };
  return { id, text: text.replace(/\{(?!name\})[^{}]*\?\}/, FILLED).replace(/^Hi \{name\},\n\n/, "Hi {name},\n\nIt's me. ") };
};

createServer(async (req, res) => {
  const answer = (code, body) => res.writeHead(code, { "content-type": "application/json; charset=utf-8" }).end(typeof body === "string" ? body : JSON.stringify(body, null, 2));
  const set = req.url.match(/^\/mode\/(\w+)$/);
  if (set) return answer(200, { mode: (mode = set[1]) });
  if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) return answer(200, asked);
  let raw = "";
  for await (const part of req) raw += part;
  const body = JSON.parse(raw);
  const said = body.messages[0].content;
  const words = JSON.parse(said.match(/<words_to_rewrite>\n([\s\S]*)\n<\/words_to_rewrite>/)[1]);
  asked.push({ url: req.url, beta: req.headers["anthropic-beta"], model: body.model, effort: body.output_config?.effort, format: body.output_config?.format?.type, fallbacks: body.fallbacks, told: said.split("</what_the_artist_told_us>")[0], ids: words.map((w) => w.id) });
  console.log(`${mode}: ${words.length} pieces, ${body.model}`);
  const message = (text, stop_reason = "end_turn") => ({ id: `msg_${asked.length}`, type: "message", role: "assistant", model: body.model, content: text ? [{ type: "text", text }] : [], stop_reason, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 500 } });
  if (mode === "refuse") return answer(200, message("", "refusal"));
  if (mode === "broken") return answer(200, message('{"words": [{"id": "x", "te', "schema_enforcement_failed"));
  if (mode === "busy") return answer(529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } });
  if (mode === "slow") return void setTimeout(() => answer(200, message("{}")), 70_000);
  await new Promise((r) => setTimeout(r, 1500));
  answer(200, message(JSON.stringify({ words: [...words.map(rewrite), { id: "h.title", text: "Nobody asked for this" }] })));
}).listen(3400, "127.0.0.1", () => console.log("Pretend Claude on http://127.0.0.1:3400"));
