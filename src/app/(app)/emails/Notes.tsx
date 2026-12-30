import Link from "next/link";
import type { NoteRow } from "@/lib/mail/store";
import { gotNote } from "./actions";

// Notes the team left about this artist's emails (from the admin page).
export function Notes({ notes, link }: { notes: NoteRow[]; link?: boolean }) {
  if (!notes.length) return null;
  return (
    <ul className="space-y-2">
      {notes.map((x) => (
        <li key={x.id} className="rounded-lg border border-foreground/60 bg-accent p-4 text-sm">
          <p className="font-semibold">A note on your emails</p>
          <p className="mt-1 break-words whitespace-pre-wrap">{x.body}</p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            {!x.read_at && (
              <form action={gotNote.bind(null, x.id)}>
                <button type="submit" className="rounded-md border border-foreground/60 bg-card px-3 py-1.5 font-medium hover:bg-accent">
                  Got it
                </button>
              </form>
            )}
            {link && x.email_id && (
              <Link href={`/emails/${x.email_id}`} className="font-medium text-foreground underline">
                See the email
              </Link>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
