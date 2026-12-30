import type { ReactNode } from "react";
import type { StarterKind } from "@/editor/starters";

// A small drawing of each starter's first page: the shape of it, no words.

const GOLD = "bg-[#e2b84b]";
const Line = ({ w, dim }: { w: string; dim?: boolean }) => <i className={`block h-1 rounded-full ${dim ? "bg-white/25" : "bg-white/80"} ${w}`} />;
const Button = () => <i className={`block h-3 w-full rounded-full ${GOLD}`} />;
const Field = () => <i className="block h-3 w-full rounded border border-white/20" />;

function Photo({ short, children }: { short?: boolean; children?: ReactNode }) {
  return (
    <i className={`flex w-full flex-col items-center justify-end gap-1 bg-[radial-gradient(80%_70%_at_65%_25%,#8a6a35,#3a2c1b_55%,#0b0b0c)] pb-2 ${short ? "h-10" : "h-16"}`}>
      {children ?? <Line w="w-10" />}
    </i>
  );
}

const SHAPES: Record<StarterKind, ReactNode> = {
  video: (
    <>
      <Photo />
      <i className="grid h-10 w-full place-items-center rounded border border-white/15 bg-white/5">
        <i className="block border-y-[5px] border-l-8 border-y-transparent border-l-white/85" />
      </i>
      <Button />
    </>
  ),
  song: (
    <>
      <Photo short />
      <i className="flex w-full items-center gap-1.5 rounded bg-white/10 p-1.5">
        <i className={`block size-5 rounded-sm ${GOLD}`} />
        <i className="block flex-1 space-y-1">
          <Line w="w-8" />
          <Line w="w-full" dim />
        </i>
      </i>
      <i className="block h-7 w-full rounded border border-[#e2b84b]/50" />
      <Button />
    </>
  ),
  circle: (
    <>
      <Photo short />
      <Field />
      <Field />
      <Field />
      <Button />
      <Line w="w-10" dim />
    </>
  ),
  feedback: (
    <>
      <Photo short />
      <i className="grid h-10 w-full place-items-center rounded border border-white/15 bg-white/5">
        <i className="block border-y-[5px] border-l-8 border-y-transparent border-l-white/85" />
      </i>
      <i className="grid w-full grid-cols-2 gap-1">
        <i className="block h-5 rounded border border-[#e2b84b]/70" />
        <i className="block h-5 rounded border border-white/25" />
      </i>
    </>
  ),
  soon: (
    <>
      <Photo />
      <i className="grid w-full grid-cols-4 gap-1">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className="block h-6 rounded bg-white/15" />
        ))}
      </i>
      <Field />
      <Button />
    </>
  ),
  links: (
    <>
      <Photo short />
      {[0, 1, 2, 3].map((i) => (
        <i key={i} className="flex h-4 w-full items-center gap-1.5 rounded bg-white/10 px-1.5">
          <i className="block size-1.5 rounded-full bg-[#e2b84b]" />
          <Line w={i % 2 ? "w-7" : "w-10"} />
        </i>
      ))}
    </>
  ),
  tour: (
    <>
      <Photo short />
      {[0, 1, 2].map((i) => (
        <i key={i} className="flex w-full items-center gap-1.5 border-b border-white/15 pb-1.5">
          <i className="block size-4 rounded-sm bg-white/20" />
          <span className="flex-1">
            <Line w={i === 1 ? "w-8" : "w-6"} />
          </span>
          <i className={`block h-2.5 w-6 rounded-full ${GOLD}`} />
        </i>
      ))}
    </>
  ),
  merch: (
    <>
      <i className="grid h-20 w-full place-items-center rounded bg-white/10">
        <i className="block h-10 w-9 bg-white/80 [clip-path:polygon(25%_0,40%_8%,60%_8%,75%_0,100%_18%,88%_38%,78%_32%,78%_100%,22%_100%,22%_32%,12%_38%,0_18%)]" />
      </i>
      <i className="flex w-full justify-between">
        <Line w="w-10" />
        <Line w="w-4" />
      </i>
      <Button />
    </>
  ),
  list: (
    <>
      <Photo />
      <Field />
      <Field />
      <Button />
    </>
  ),
  backstage: (
    <>
      <i className="flex h-20 w-14 flex-col items-center gap-1.5 rounded-md border border-[#e2b84b]/60 bg-white/10 pt-1.5">
        <i className="block h-1 w-4 rounded-full bg-black/60" />
        <i className={`mt-1 block size-5 rounded-full ${GOLD}`} />
        <Line w="w-8" />
        <Line w="w-6" dim />
      </i>
      <i className="flex w-full items-center gap-1.5 rounded bg-white/10 p-1.5">
        <i className={`block size-4 rounded-sm ${GOLD}`} />
        <Line w="w-10" dim />
      </i>
    </>
  ),
  party: (
    <>
      <Photo short />
      <i className="flex w-full flex-col items-center gap-1.5 rounded border border-[#e2b84b]/50 p-1.5">
        <i className="flex h-4 items-end gap-0.5">
          {["h-2", "h-4", "h-3", "h-4", "h-2"].map((h, i) => (
            <i key={i} className={`block w-1 rounded-full ${h} ${GOLD}`} />
          ))}
        </i>
        <Line w="w-10" />
        <Button />
      </i>
      <Field />
    </>
  ),
  customsong: (
    <>
      <Photo short />
      <Line w="w-8" />
      {[0, 1, 2].map((i) => (
        <i key={i} className="block h-4 w-full rounded border border-white/20" />
      ))}
      <Button />
    </>
  ),
  privateshow: (
    <>
      <i className="flex h-16 w-full items-end justify-center bg-[conic-gradient(from_160deg_at_50%_0%,transparent_0deg,#e2b84b80_12deg_28deg,transparent_40deg)]">
        <i className="block h-2 w-10 rounded-t bg-white/40" />
      </i>
      <Line w="w-8" />
      <Field />
      <Field />
      <Button />
    </>
  ),
  blank: <i className="grid h-24 w-full place-items-center rounded border border-dashed border-white/25 text-xl text-white/50 not-italic">+</i>,
};

export function StarterThumb({ kind }: { kind: StarterKind }) {
  return (
    <span
      aria-hidden
      className="flex w-24 shrink-0 items-end justify-center rounded-xl bg-zinc-200/70 pt-3 transition-colors group-hover:bg-zinc-200 sm:h-44 sm:w-full sm:rounded-none sm:pt-5"
    >
      <span className="flex h-28 w-20 flex-col items-center gap-1.5 overflow-hidden rounded-t-xl border-x-[3px] border-t-[3px] border-zinc-800 bg-[#0b0b0c] p-1.5 sm:h-full sm:w-32 sm:gap-2 sm:p-2">
        {SHAPES[kind]}
      </span>
    </span>
  );
}
