"use client";

// Picking a new block: a search by the "+", and the full list in the Add drawer.

import { useDraggable } from "@dnd-kit/core";
import { useMemo } from "react";
import { BLOCKS } from "@/blocks/registry";
import type { BlockDef } from "@/blocks/types";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { canContain } from "@/lib/tree";
import type { BlockType } from "@/lib/types";

const GROUPS = [
  { id: "Content", title: "Words" },
  { id: "Media", title: "Music, video and photos" },
  { id: "Action", title: "Things fans do" },
  { id: "Layout", title: "Layout" },
] as const;

const HINTS: Record<BlockType, string> = {
  hero: "Your photo and the big title",
  heading: "A headline",
  text: "A paragraph or two",
  quotes: "What fans say about you",
  faq: "Questions with answers that open",
  pass: "A page only for people who've joined",
  image: "A photo or artwork",
  video: "YouTube, Vimeo or your own file",
  music: "A song from Spotify, Apple Music and more",
  button: "Sends fans to a page or link",
  form: "Collects names and emails",
  reward: "Something they earn by listening",
  inbox: "Tells them to check their email",
  survey: "Ask fans a few questions",
  party: "Save a spot, with reminders",
  links: "All your links in one list",
  shows: "Dates with ticket links",
  offer: "Merch, music or an experience",
  countdown: "Counts down to a moment",
  bar: "A button that stays in sight",
  spacer: "Space or a line between blocks",
  columns: "Blocks side by side",
  section: "A panel that holds blocks",
};

// Every word typed has to start a word in there somewhere. The block's own name comes first.
function match(value: string, search: string) {
  const words = value.toLowerCase().split(/[^a-z0-9']+/);
  const typed = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!typed.every((t) => words.some((w) => w.startsWith(t)))) return 0;
  return typed.length && words[0].startsWith(typed[0]) ? 1 : 0.5;
}

export function BlockPicker({ at, parentType, onPick, onClose }: { at: DOMRect | null; parentType: BlockType | null; onPick: (type: BlockType) => void; onClose: () => void }) {
  const anchor = useMemo(() => ({ current: { getBoundingClientRect: () => at ?? new DOMRect() } }), [at]);
  return (
    <Popover open={!!at} onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent side="right" align="start" className="w-80 overflow-hidden p-0" onCloseAutoFocus={(e) => e.preventDefault()}>
        <Command filter={match} className="rounded-none bg-transparent">
          <CommandInput placeholder="What do you want to add?" />
          <CommandList className="max-h-[min(24rem,60dvh)] p-1.5">
            <CommandEmpty className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing by that name. Try “music” or “email”.</CommandEmpty>
            {GROUPS.map((g) => (
              <CommandGroup key={g.id} heading={g.title}>
                {BLOCKS.filter((b) => b.group === g.id && canContain(parentType, b.type)).map((b) => (
                  <CommandItem key={b.type} value={`${b.label} ${HINTS[b.type]} ${b.type}`} onSelect={() => onPick(b.type)} className="gap-3 rounded-md px-2 py-1.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-foreground/[0.07]">
                      <b.icon className="size-4 text-foreground/80" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{b.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{HINTS[b.type]}</span>
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function AddPanel({ onAdd }: { onAdd: (type: BlockType) => void }) {
  return (
    <div className="space-y-6">
      {GROUPS.map((g) => (
        <section key={g.id}>
          <h3 className="mb-2 text-[0.8125rem] font-medium text-muted-foreground">{g.title}</h3>
          <div className="grid grid-cols-2 gap-2">
            {BLOCKS.filter((b) => b.group === g.id).map((b) => (
              <Tile key={b.type} def={b} onAdd={onAdd} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Tile({ def, onAdd }: { def: BlockDef; onAdd: (type: BlockType) => void }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `add:${def.type}`, data: { type: def.type } });
  return (
    <button
      ref={setNodeRef}
      type="button"
      title={HINTS[def.type]}
      // Dragged with a mouse; on a touch screen the list has to scroll, so there it's a press.
      onPointerDown={(e) => e.pointerType === "mouse" && listeners?.onPointerDown?.(e)}
      onClick={() => onAdd(def.type)}
      className={`flex h-[4.75rem] cursor-grab flex-col justify-between rounded-md bg-foreground/[0.05] p-3 text-left transition-colors hover:bg-foreground/[0.11] active:cursor-grabbing ${isDragging ? "opacity-40" : ""}`}
    >
      <def.icon className="size-[1.125rem] text-foreground/75" aria-hidden />
      <span className="truncate text-[0.8125rem] font-medium">{def.label}</span>
    </button>
  );
}
