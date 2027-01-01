// An email as a fan sees it on their phone. The email is drawn by the same code
// that sends it, inside a locked frame: no scripts, and its links go nowhere.

// While building on this computer, browsers keep pictures stored here out of a
// fully locked frame. Scripts stay off either way.
const LOCK = process.env.NODE_ENV === "development" ? "allow-same-origin" : "";

export function Preview({ html, subject, from }: { html: string; subject: string; from: string }) {
  return (
    <section aria-label="How it looks" className="self-start md:sticky md:top-4">
      <div className="mx-auto max-w-[400px] overflow-hidden rounded-[28px] border-8 border-zinc-900 bg-white text-zinc-900">
        <div className="border-b border-zinc-200 px-5 py-4">
          <p className="font-semibold break-words">{subject || "Your subject"}</p>
          <p className="mt-0.5 text-sm text-zinc-600">{from}</p>
        </div>
        <iframe title="How it looks on a phone" sandbox={LOCK} srcDoc={html} className="pointer-events-auto h-[520px] w-full" />
      </div>
    </section>
  );
}
