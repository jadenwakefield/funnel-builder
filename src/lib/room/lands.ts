import { cityById } from "./cities.ts";
import { COUNTRIES, LAND } from "./land.ts";
import { dotAt, unpack } from "./projection.ts";

// The map's dots, country by country, and which countries to light. Pure.

// Each country's dots as one path: thousands of separate ones would slow a phone down.
export const SHAPES: Record<string, string> = {};
LAND.forEach((packed, row) => {
  const codes = [...COUNTRIES[row].matchAll(/([A-Z]{2})(\d*)/g)].flatMap(([, code, n]) => Array<string>(Number(n) || 1).fill(code));
  let i = 0;
  [...unpack(packed)].forEach((on, col) => {
    if (on !== "1") return;
    const { x, y } = dotAt(col, row);
    const code = codes[i++];
    SHAPES[code] = `${SHAPES[code] ?? ""}M${x.toFixed(2)} ${y.toFixed(2)}h0`;
  });
});

// Countries from towns: all a fan can see is who has put a town on the map.
export function landsOf(towns: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(towns)) {
    const code = cityById(id)?.country;
    if (code && n > 0) out[code] = (out[code] ?? 0) + n;
  }
  return out;
}

// How brightly a country is lit, 0 to 1. The one with the most is full; one fan is
// always easy to see. The root keeps a big home crowd from hiding everyone else.
export const glow = (fans: number, most: number) => (fans > 0 ? Math.round((0.38 + 0.62 * Math.sqrt(fans / Math.max(most, 1))) * 100) / 100 : 0);
