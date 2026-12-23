// LOCAL TESTING ONLY: a stand-in for Artist OS (docs/ARTIST-OS-SIGN-IN.md).
// A page with "Funnels" links. Each one makes a fresh pass and redirects to the
// builder on this computer, the way the real Artist OS route will.
// Run: npm run fake:artist-os, then open http://localhost:3200
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { SignJWT } from "jose";

const BUILDER = "http://localhost:3100"; // fixed, so a pass can't go anywhere else
const PORT = 3200;
const secret = (process.env.ARTIST_OS_SIGN_IN_SECRET ?? "").trim();
if (secret.length < 32) throw new Error("Set ARTIST_OS_SIGN_IN_SECRET in .env.local first (docs/ARTIST-OS-SIGN-IN.md).");
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) throw new Error("Only for the database on this computer.");

// The same made-up artist always gets the same Artist OS id.
const idFor = (name) => {
  const h = createHash("sha256").update(name).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const cases = [
  ["Funnels, as Ana", "who=ana&email=ana@funnel.test"],
  ["Funnels, as Ben", "who=ben&email=ben@funnel.test"],
  ["Ana, after changing email", "who=ana&email=ana.new@funnel.test"],
  ["Ana, with Ben's email (clash)", "who=ana&email=ben@funnel.test"],
  ["Cam, email not confirmed", "who=cam&email=cam@funnel.test&confirmed=no"],
  ["Ana, with an old pass", "who=ana&email=ana@funnel.test&age=120"],
  ["Ana, pass for another app", "who=ana&email=ana@funnel.test&aud=another-app"],
];

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === "/") {
    const links = cases.map(([label, q]) => `<li><a href="/funnels?${q.replaceAll("&", "&amp;")}">${label}</a></li>`).join("");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(`<!doctype html><title>Fake Artist OS</title><h1>Fake Artist OS</h1><ul>${links}</ul>`);
  }
  if (url.pathname !== "/funnels") return res.writeHead(404).end();
  const q = url.searchParams;
  const iat = Math.floor(Date.now() / 1000) - Number(q.get("age") ?? 0);
  const pass = await new SignJWT({ email: q.get("email") ?? "", email_verified: q.get("confirmed") !== "no", name: q.get("who") ?? "" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("artist-os")
    .setAudience(q.get("aud") ?? "funnel-builder")
    .setSubject(idFor(q.get("who") ?? ""))
    .setJti(randomUUID())
    .setIssuedAt(iat)
    .setExpirationTime(iat + 60)
    .sign(new TextEncoder().encode(secret));
  res.writeHead(303, { Location: `${BUILDER}/auth/artist-os#pass=${pass}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }).end();
}).listen(PORT, "127.0.0.1", () => console.log(`Fake Artist OS: http://localhost:${PORT}`));
