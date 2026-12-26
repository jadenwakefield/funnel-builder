// Every block the builder knows. Add a block here and it shows up in the
// editor's "Add a block" list, gets a settings panel and renders on pages.

import type { Block, BlockStyle, BlockType } from "@/lib/types";
import { newId } from "@/lib/tree";
import type { BlockDef } from "./types";
import { heading } from "./heading";
import { text } from "./text";
import { image } from "./image";
import { video } from "./video";
import { music } from "./music";
import { button } from "./button";
import { form } from "./form";
import { countdown } from "./countdown";
import { offer } from "./offer";
import { spacer } from "./spacer";
import { columns } from "./columns";
import { section } from "./section";
import { hero } from "./hero";
import { reward } from "./reward";
import { inbox } from "./inbox";
import { links } from "./links";
import { shows } from "./shows";
import { quotes } from "./quotes";
import { faq } from "./faq";
import { bar } from "./bar";
import { survey } from "./survey";
import { party } from "./party";
import { pass } from "./pass";

export const BLOCKS: BlockDef[] = [
  hero, heading, text, quotes, faq, pass,
  image, video, music,
  button, form, reward, inbox, survey, party, links, shows, offer, countdown, bar,
  spacer, columns, section,
];

export const REGISTRY = Object.fromEntries(BLOCKS.map((b) => [b.type, b])) as Record<BlockType, BlockDef>;

// A block's name in the editor. An old version may hold a type that's gone.
export const blockName = (type: BlockType) => REGISTRY[type]?.label ?? type;

export const DEFAULT_STYLE: BlockStyle = {
  align: "left",
  spaceAbove: "s",
  spaceBelow: "s",
  width: "normal",
  textColour: "text",
  hideOnPhone: false,
  hideOnDesktop: false,
};

export function newBlock(type: BlockType): Block {
  const def = REGISTRY[type];
  const props = def.defaults();
  const block: Block = { id: newId(), type, props, style: { ...DEFAULT_STYLE, ...def.styleDefaults } };
  if (def.lists) block.children = Array.from({ length: def.lists(props) }, () => []);
  return block;
}
