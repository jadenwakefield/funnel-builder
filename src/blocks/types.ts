// What a block folder exports. To add a block: make a folder with an index.tsx
// that exports a BlockDef, then add it to registry.ts. That's all.

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Block, BlockStyle, BlockType, Props } from "@/lib/types";
import type { LockStatus } from "@/runtime/context";

type FieldBase = {
  key: string;
  label: string;
  help?: string;
  // Only show this field when the block's props match (e.g. a "date" field only for fixed countdowns).
  showIf?: (props: Props) => boolean;
};

// A "list" field: rows the artist adds, moves and removes (shows, links, quotes).
type ListField = {
  kind: "list";
  itemLabel: string; // "show" → "Add a show"
  fields: Field[];
  newItem: () => Props;
  itemSummary: (item: Props) => string; // the row's name when it's closed
};

export type Field = FieldBase &
  (
    | ListField
    | { kind: "date" } // a plain day, no time
    | { kind: "text" | "url" | "datetime"; placeholder?: string }
    | { kind: "image"; placeholder?: string } // a photo: upload one, or paste a link
    | { kind: "textarea"; placeholder?: string; rows?: number; styled?: boolean } // styled: bold, italic and links
    | { kind: "number"; min?: number; max?: number; step?: number; suffix?: string }
    | { kind: "select"; options: { value: string; label: string }[] }
    | { kind: "toggle"; onIfUnset?: boolean } // onIfUnset: a block made before this setting existed counts as on
    | { kind: "colour" }
    | { kind: "step" } // pick a step in this funnel
    | { kind: "own"; what: "survey" | "party" } // pick one of the artist's surveys or listening parties
    | { kind: "block"; types: BlockType[] } // pick a block on this step
  );

export type RenderProps = {
  block: Block;
  // Lock state, for blocks that draw their own locked look (handlesLock).
  lock: LockStatus;
  // Containers (Columns, Section) call this to draw one of their lists.
  renderList?: (col: number) => ReactNode;
};

export type BlockDef = {
  type: BlockType;
  label: string;
  icon: LucideIcon;
  group: "Content" | "Media" | "Action" | "Layout";
  defaults: () => Props;
  styleDefaults?: Partial<BlockStyle>;
  fields: Field[];
  // Containers say how many lists they start with.
  lists?: (props: Props) => number;
  // A short line shown in the editor (e.g. layer names, "pick a block" lists).
  summary?: (props: Props) => string;
  // True if Render draws its own "locked" look (the Button does: greyed with a timer).
  // Otherwise the page fades the block and shows the timer over it.
  handlesLock?: boolean;
  Render: (p: RenderProps) => ReactNode;
};
