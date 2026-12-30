"use client";

import type { SurveyLink } from "@/lib/surveys/store";

// Under an email's button: point it at a survey. Each fan's link is made their
// own when the email goes out (src/lib/mail/run.ts), so answers carry their name.
export function SurveyPicker({ surveys, label, url, onPick, className }: { surveys: SurveyLink[]; label: string; url: string; onPick: (b: { button_label: string; button_url: string }) => void; className: string }) {
  const now = surveys.find((s) => url.trim().startsWith(s.url));
  if (now) return <p className="rounded-md bg-accent px-3 py-2 text-sm text-foreground">The button opens your survey, &ldquo;{now.title}&rdquo;. You&apos;ll see who said what.</p>;
  if (!surveys.length) return null;
  return (
    <label className="block text-sm font-medium">
      Or send them to a survey
      <select
        value=""
        onChange={(e) => {
          const s = surveys.find((x) => x.id === e.target.value);
          if (s) onPick({ button_label: label.trim() ? label : "Answer the questions", button_url: s.url });
        }}
        className={className}
      >
        <option value="">Pick a survey</option>
        {surveys.map((s) => (
          <option key={s.id} value={s.id}>
            {s.title}
          </option>
        ))}
      </select>
    </label>
  );
}
