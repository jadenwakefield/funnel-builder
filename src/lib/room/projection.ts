// Where a place sits on Side Stage's map. The map is rows of dots, every second
// row nudged half a dot along. Flat and pure, so the page, the tests and
// scripts/make-land.mjs all agree.

export const across = 150; // dots in a row
export const STEP = 360 / across; // degrees between two dots
const rad = Math.PI / 180;
// Miller's projection: the familiar flat map, without Mercator's giant north.
const up = (lat: number) => (1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * rad))) / rad;
const back = (y: number) => ((Math.atan(Math.exp(0.8 * y * rad)) - Math.PI / 4) / 0.4) / rad;

const TOP = up(76);
const BOTTOM = up(-56);
const ROW = STEP * 0.87;
export const down = Math.ceil((TOP - BOTTOM) / ROW);
// Cut through the Pacific just east of Asia, so nothing people live on is split.
const WEST = -169;

export const lonAt = (col: number, row: number) => {
  const lon = WEST + (col + (row % 2 ? 0.75 : 0.25)) * STEP;
  return lon > 180 ? lon - 360 : lon;
};
export const latAt = (row: number) => back(TOP - (row + 0.5) * ROW);

// Sizes in the map's own units (one unit is one dot across).
export const WIDTH = across + 0.5;
export const HEIGHT = down * 0.87;
export const dotAt = (col: number, row: number) => ({ x: col + (row % 2 ? 0.75 : 0.25), y: (row + 0.5) * 0.87 });
export function spotAt(lat: number, lon: number): { x: number; y: number } {
  const from = (lon - WEST + 360) % 360;
  // To a thousandth of a dot: browsers and the server don't agree past that.
  const near = (n: number) => Math.round(n * 1000) / 1000;
  return { x: near(from / STEP), y: near((TOP - up(lat)) / STEP) };
}

// A row of land.ts as 0s and 1s: the reverse of toString(36) in scripts/make-land.mjs.
export const unpack = (row: string) => [...row].reduce((n, c) => n * BigInt(36) + BigInt(parseInt(c, 36)), BigInt(0)).toString(2).slice(1);
