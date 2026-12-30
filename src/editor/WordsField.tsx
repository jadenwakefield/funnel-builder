"use client";

// A longer piece of writing, with bold, italic and links a press away. It's
// kept as plain text with **bold**, *italic* and [words](link) in it.

import { Bold, Italic, Link2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { input } from "./fields";

export function WordsField({ label, value, rows, onChange }: { label: string; value: string; rows: number; onChange: (v: string) => void }) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [linking, setLinking] = useState<{ from: number; to: number } | null>(null);
  const [url, setUrl] = useState("");

  // Typed in by the browser, so its own undo still works.
  const put = (from: number, to: number, text: string, selFrom: number, selTo: number) => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(from, to);
    if (!document.execCommand("insertText", false, text)) onChange(value.slice(0, from) + text + value.slice(to));
    el.setSelectionRange(selFrom, selTo);
  };

  // Marks the chosen words, or takes the marks off again.
  const wrap = (mark: "**" | "*") => {
    const el = ref.current;
    if (!el) return;
    let { selectionStart: a, selectionEnd: b } = el;
    if (a === b) {
      // Nothing chosen: the word the cursor is in.
      while (a > 0 && /\S/.test(value[a - 1])) a--;
      while (b < value.length && /\S/.test(value[b])) b++;
      if (a === b) return el.focus();
    }
    while (a < b && /\s/.test(value[a])) a++;
    while (b > a && /\s/.test(value[b - 1])) b--;
    const n = mark.length;
    const words = value.slice(a, b);
    // One star either side means italic only when it isn't half of a bold.
    const has = (s: string) => s.length > n * 2 && s.startsWith(mark) && s.endsWith(mark) && (n === 2 || !s.startsWith("**") || s.startsWith("***"));
    const around = value.slice(Math.max(0, a - n), b + n);
    if (has(words)) return put(a, b, words.slice(n, -n), a, b - n * 2);
    if (a >= n && around.length === words.length + n * 2 && has(around) && (n === 2 || value[a - 2] !== "*" || value[a - 3] === "*")) return put(a - n, b + n, words, a - n, b - n);
    put(a, b, mark + words + mark, a + n, b + n);
  };

  const link = () => {
    const el = ref.current;
    if (!el) return;
    setLinking(linking ? null : { from: el.selectionStart, to: el.selectionEnd });
    setUrl("");
  };
  const addLink = () => {
    if (!linking || !url.trim()) return;
    const to = /^(https?:|mailto:|tel:)/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    const words = value.slice(linking.from, linking.to).trim() || "this link";
    const end = linking.from + words.length + to.length + 4;
    put(linking.from, linking.to, `[${words}](${to})`, end, end);
    setLinking(null);
  };

  const tool = "grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground aria-pressed:bg-foreground/10 aria-pressed:text-foreground [&_svg]:size-3.5";
  const stay = (e: React.MouseEvent) => e.preventDefault(); // keeps the words chosen
  return (
    <div className="space-y-1.5">
      <div className="flex items-end justify-between gap-2">
        <label htmlFor={id} className="text-[0.8125rem] font-medium text-foreground/90">
          {label}
        </label>
        <div role="toolbar" aria-label="Style the words" className="flex gap-0.5">
          <button type="button" className={tool} title="Bold (Ctrl+B)" aria-label="Bold" onMouseDown={stay} onClick={() => wrap("**")}>
            <Bold />
          </button>
          <button type="button" className={tool} title="Italic (Ctrl+I)" aria-label="Italic" onMouseDown={stay} onClick={() => wrap("*")}>
            <Italic />
          </button>
          <button type="button" className={tool} title="Link" aria-label="Link" aria-pressed={!!linking} onMouseDown={stay} onClick={link}>
            <Link2 />
          </button>
        </div>
      </div>
      {linking && (
        <div className="flex gap-1.5">
          <input
            autoFocus
            type="url"
            aria-label="Link"
            placeholder="Paste the link"
            className={input}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addLink();
              }
              if (e.key === "Escape") setLinking(null);
            }}
          />
          <Button type="button" variant="secondary" onClick={addLink} disabled={!url.trim()}>
            Add
          </Button>
        </div>
      )}
      <textarea
        id={id}
        ref={ref}
        rows={rows}
        className={`${input} max-h-96 [field-sizing:content]`}
        style={{ minHeight: `${rows * 1.25 + 1.125}rem` }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
          const mark = { b: "**", i: "*" }[e.key.toLowerCase()] as "**" | "*" | undefined;
          if (!mark) return;
          e.preventDefault();
          wrap(mark);
        }}
      />
    </div>
  );
}
