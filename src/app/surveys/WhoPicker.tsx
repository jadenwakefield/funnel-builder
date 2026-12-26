"use client";

import type { Asked, Who } from "@/lib/surveys/who";

// "Who gets it": everyone, or only the fans who gave certain answers to one of
// the artist's survey questions.
export function WhoPicker({ surveys, value, onChange, className }: { surveys: Asked[]; value: Who | null; onChange: (who: Who | null) => void; className: string }) {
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
        Who gets it
        <select value={at} onChange={(e) => pick(e.target.value)} className={className}>
          <option value="">Everyone</option>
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
        <fieldset className="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
          <legend className="sr-only">Fans who said</legend>
          <p aria-hidden className="text-xs text-zinc-600">Fans who said any of these:</p>
          {[...new Set([...q.options, ...value.any])].map((o) => (
            <label key={o} className={tick}>
              <input type="checkbox" checked={value.any.includes(o)} onChange={(e) => onChange({ ...value, any: e.target.checked ? [...value.any, o] : value.any.filter((v) => v !== o) })} className="size-4 accent-blue-600" />
              <span className="min-w-0 break-words">{o}</span>
              {!q.options.includes(o) && <span className="text-xs text-red-700">not an answer any more</span>}
            </label>
          ))}
          <label className={`${tick} mt-1 border-t border-zinc-200 pt-1`}>
            <input type="checkbox" checked={value.rest} onChange={(e) => onChange({ ...value, rest: e.target.checked })} className="size-4 accent-blue-600" />
            Fans who haven&apos;t answered yet
          </label>
        </fieldset>
      )}
    </div>
  );
}
