"use client";

import type { Asked, Who } from "@/lib/surveys/who";

// "Who gets it": everyone, or only the fans who gave certain answers to one of
// the artist's survey questions.
export function WhoPicker({ surveys, value, onChange, className, label = "Who gets it", none = "Everyone" }: { surveys: Asked[]; value: Who | null; onChange: (who: Who | null) => void; className: string; label?: string; none?: string }) {
  const usable = surveys.filter((s) => s.questions.length);
  const at = value ? `${value.survey}/${value.q}` : "";
  const q = usable.find((s) => s.id === value?.survey)?.questions.find((x) => x.id === value?.q);
  if (!usable.length && !value) return null;
  const pick = (key: string) => {
    const [survey, id] = key.split("/");
    onChange(id ? { survey, q: id, any: [], rest: false } : null);
  };
  const tick = "flex min-h-9 items-center gap-2.5 text-sm";
  return (
    <div>
      <label className="block text-sm font-medium">
        {label}
        <select value={at} onChange={(e) => pick(e.target.value)} className={className}>
          <option value="">{none}</option>
          {value && !q && <option value={at}>A question that&apos;s gone</option>}
          {usable.map((s) => (
            <optgroup key={s.id} label={`By their answer in "${s.title}"`}>
              {s.questions.map((x) => (
                <option key={x.id} value={`${s.id}/${x.id}`}>
                  {x.text}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {value && q && (
        <fieldset className="mt-2 rounded-lg border bg-secondary/50 px-3 py-2">
          <legend className="sr-only">Fans who said</legend>
          <p aria-hidden className="text-xs text-muted-foreground">Fans who said any of these:</p>
          {[...new Set([...q.options, ...value.any])].map((o) => (
            <label key={o} className={tick}>
              <input type="checkbox" checked={value.any.includes(o)} onChange={(e) => onChange({ ...value, any: e.target.checked ? [...value.any, o] : value.any.filter((v) => v !== o) })} className="size-4 accent-foreground" />
              <span className="min-w-0 break-words">{o}</span>
              {!q.options.includes(o) && <span className="text-xs text-destructive">not an answer any more</span>}
            </label>
          ))}
          <label className={`${tick} mt-1 border-t pt-1`}>
            <input type="checkbox" checked={value.rest} onChange={(e) => onChange({ ...value, rest: e.target.checked })} className="size-4 accent-foreground" />
            Fans who haven&apos;t answered yet
          </label>
        </fieldset>
      )}
    </div>
  );
}
