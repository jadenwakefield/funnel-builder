import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { cityKey, topCities } from "@/lib/cities";
import { Markdown } from "@/lib/markdown";
import { adminArtists, adminEmails, requireAdmin, type Note } from "@/lib/mail/admin";
import { dayOf } from "@/lib/mail/sequence";
import { restart } from "../actions";
import { NoteForm, PauseForm } from "./Controls";

export const metadata: Metadata = { title: "Admin: an artist's emails · Funnel Builder", robots: { index: false } };

// Read what one artist sends, leave a note on it, pause or restart them.

export default function AdminArtistPage({ params }: PageProps<"/admin/[artist]">) {
  return (
    <main className="min-h-dvh bg-zinc-100 font-sans text-zinc-900">
      <header className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <Link href="/admin" className="text-sm text-zinc-600 hover:text-zinc-900">
          ← Artists&apos; emails
        </Link>
      </header>
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <Body params={params} />
        </Suspense>
      </div>
    </main>
  );
}

const n = (v: number) => v.toLocaleString("en-AU");
const when = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Australia/Sydney" });
const cityName = (city: string) => topCities([{ city, unsubscribedAt: null }]).find((c) => c.key === cityKey(city))?.name ?? city;

async function Body({ params }: { params: PageProps<"/admin/[artist]">["params"] }) {
  await requireAdmin();
  const { artist: id } = await params;
  const artist = (await adminArtists()).find((a) => a.artist_id === id);
  if (!artist) notFound();
  const { emails, sequences, notes } = await adminEmails(id);
  return (
    <>
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <h1 className="text-lg font-semibold">{artist.from_name}</h1>
        <p className="mt-0.5 text-sm break-all text-zinc-600">{artist.reply_to}</p>
        <p className="mt-3 text-sm">
          {n(artist.today)} sent today, {n(artist.month)} this month{artist.waiting > 0 && `, ${n(artist.waiting)} waiting to go`}.
        </p>
        {artist.paused_at ? (
          <div className="mt-4 rounded-md bg-red-50 p-3">
            <p className="text-sm text-red-900">
              <strong>{artist.paused_by === "auto" ? "Paused automatically" : "Paused by you"}</strong> on {when.format(new Date(artist.paused_at))}
              {artist.pause_reason && `: ${artist.pause_reason}`}.
            </p>
            <form action={restart.bind(null, id)} className="mt-3 flex flex-wrap items-center gap-3">
              <button type="submit" className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700">
                Restart their emails
              </button>
              {artist.waiting > 0 && <span className="text-sm text-red-900">The {n(artist.waiting)} waiting will go out.</span>}
            </form>
          </div>
        ) : (
          <PauseForm artistId={id} />
        )}
      </section>

      <Notes notes={notes.filter((x) => !x.email_id)} />
      <section className="rounded-lg border border-zinc-200 bg-white p-4">
        <NoteForm artistId={id} emailId={null} label={`Leave ${artist.from_name} a note`} />
      </section>

      {sequences.length > 0 && <h2 className="pt-2 font-semibold">Emails fans get after they join</h2>}
      {sequences.map((s) => {
        const list = s.emails ?? [];
        const day = dayOf(list);
        return (
          <details key={s.funnel_id} className="rounded-lg border border-zinc-200 bg-white p-4">
            <summary className="cursor-pointer">
              <span className="font-semibold break-words">{s.funnel_name}</span>
              <span className="mt-1 block text-sm text-zinc-600 tabular-nums">
                {s.status === "on" ? "On" : "Paused by them"} · {list.length} {list.length === 1 ? "email" : "emails"} · {n(s.part_way)} part-way through · {n(s.finished)} finished
              </span>
            </summary>
            <ol className="mt-4 space-y-4">
              {list.map((e, i) => (
                <li key={e.id}>
                  <h3 className="font-semibold break-words">
                    {i + 1}. {e.subject}
                  </h3>
                  <p className="mt-0.5 text-sm text-zinc-600">{day[i] === 0 ? "Straight away" : `Day ${day[i]}`}</p>
                  <Words body={e.body} song={e.song_title} songUrl={e.song_url} label={e.button_label} url={e.button_url} />
                </li>
              ))}
            </ol>
          </details>
        );
      })}

      <h2 className="pt-2 font-semibold">What they&apos;ve sent</h2>
      {!emails.length && <p className="text-sm text-zinc-600">Nothing yet.</p>}
      {emails.map((e, i) => (
        <article key={e.email_id ?? `s${i}`} className="rounded-lg border border-zinc-200 bg-white p-4">
          <h3 className="font-semibold break-words">{e.subject}</h3>
          <p className="mt-1 text-sm text-zinc-600">
            {!e.email_id ? `${e.step_id ? `After joining ${e.funnel_name ?? "a funnel"}` : "Welcome email"} · last sent ${when.format(new Date(e.last_at))}` : `${when.format(new Date(e.first_at))} · ${e.city ? `Fans in ${cityName(e.city)}` : "Everyone"}`}
            {e.status === "stopped" && " · Stopped part-way"}
            {e.status === "sending" && " · Still sending"}
          </p>
          <p className="mt-1 text-sm tabular-nums">
            {n(e.sent)} of {n(e.total)} sent · {n(e.complained)} marked as spam · {n(e.bounced)} dead addresses · {n(e.unsubscribed)} unsubscribed
          </p>
          <Words body={e.body} gift={e.gift_url} song={e.song_title} songUrl={e.song_url} label={e.button_label} url={e.button_url} />
          {e.email_id && (
            <div className="mt-3 space-y-3">
              <Notes notes={notes.filter((x) => x.email_id === e.email_id)} />
              <NoteForm artistId={id} emailId={e.email_id} label="Leave a note on this email" />
            </div>
          )}
        </article>
      ))}
    </>
  );
}

function Words({ body, gift, song, songUrl, label, url }: { body: string; gift?: string; song: string; songUrl: string; label: string; url: string }) {
  const extras = [
    ["Download", "", gift],
    ["Song", song, songUrl],
    ["Button", label, url],
  ].filter(([, , link]) => link);
  return (
    <div className="mt-3 rounded-md bg-zinc-50 p-4 text-sm leading-relaxed break-words">
      <Markdown text={body} />
      {extras.map(([kind, name, link]) => (
        <p key={kind} className="mt-3">
          <strong>{kind}:</strong> {name} <span className="break-all text-zinc-600">({link})</span>
        </p>
      ))}
    </div>
  );
}

function Notes({ notes }: { notes: Note[] }) {
  if (!notes.length) return null;
  return (
    <ul className="space-y-2">
      {notes.map((x) => (
        <li key={x.id} className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm">
          <p className="whitespace-pre-wrap break-words">{x.body}</p>
          <p className="mt-1 text-xs text-zinc-600">
            You, {when.format(new Date(x.created_at))} · {x.read_at ? "They've read it" : "Not read yet"}
          </p>
        </li>
      ))}
    </ul>
  );
}
