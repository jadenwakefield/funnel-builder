// A person in a list: their initials on a quiet tint that's always the same for
// the same person, so a long list is easy to find your way around. Decorative.

const TINTS = [25, 70, 140, 200, 250, 310];

export function Face({ name, size = "size-9 text-xs", className = "" }: { name: string; size?: string; className?: string }) {
  let h = 5;
  for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) % 9973;
  const words = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  const print = ((words[0]?.[0] ?? "?") + (words.length > 1 ? words.at(-1)![0] : "")).toUpperCase();
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-semibold tracking-tight ring-1 ring-foreground/10 ring-inset ${size} ${className}`}
      style={{ background: `color-mix(in oklab, oklch(0.62 0.07 ${TINTS[h % TINTS.length]}) 34%, var(--card))` }}
    >
      {print}
    </span>
  );
}
