// Moving around the board: where it is and how far it's zoomed. Kept outside
// React and written straight to the page, so panning and zooming stay smooth
// however many blocks are on it.

export type View = { x: number; y: number; z: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type Insets = { top: number; right: number; bottom: number; left: number };

export const MIN_ZOOM = 0.08;
export const MAX_ZOOM = 2;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
const ease = (t: number) => 1 - (1 - t) ** 4;

export class BoardView {
  at: View = { x: 0, y: 0, z: 1 };
  insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  // Nobody has moved it yet, so it can still settle as photos load.
  untouched = true;
  private board: HTMLElement | null = null;
  private world: HTMLElement | null = null;
  private listeners = new Set<(v: View) => void>();
  private raf = 0;
  private rest: ReturnType<typeof setTimeout> | undefined;

  attach(board: HTMLElement, world: HTMLElement) {
    this.board = board;
    this.world = world;
    this.paint();
    return () => {
      cancelAnimationFrame(this.raf);
      clearTimeout(this.rest);
      this.board = this.world = null;
    };
  }

  // What the panels cover, so everything lands in what's left.
  inset(insets: Insets) {
    this.insets = insets;
  }
  touch() {
    this.untouched = false;
  }

  // Told straight away, then on every move.
  subscribe = (fn: (v: View) => void) => {
    this.listeners.add(fn);
    fn(this.at);
    return () => void this.listeners.delete(fn);
  };
  // For useSyncExternalStore: the zoom, as a whole percentage.
  watch = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  percent = () => Math.round(this.at.z * 100);

  private paint() {
    const { x, y, z } = this.at;
    if (this.world) {
      this.world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
      // Moved as one picture while it's moving, drawn sharp again once it stops.
      this.world.style.willChange = "transform";
      clearTimeout(this.rest);
      this.rest = setTimeout(() => this.world && (this.world.style.willChange = "auto"), 160);
    }
    if (this.board) {
      let gap = 28 * z;
      while (gap < 16) gap *= 2;
      this.board.style.backgroundSize = `${gap}px ${gap}px`;
      this.board.style.backgroundPosition = `${x}px ${y}px`;
    }
    for (const fn of this.listeners) fn(this.at);
  }

  set(next: View) {
    cancelAnimationFrame(this.raf);
    this.at = { ...next, z: clampZoom(next.z) };
    this.paint();
  }

  pan(dx: number, dy: number) {
    this.untouched = false;
    this.set({ ...this.at, x: this.at.x + dx, y: this.at.y + dy });
  }

  // Zoom around a point on the board, which stays where it is.
  zoomAt(px: number, py: number, factor: number) {
    this.untouched = false;
    const { x, y, z } = this.at;
    const next = clampZoom(z * factor);
    const k = next / z;
    this.set({ x: px - (px - x) * k, y: py - (py - y) * k, z: next });
  }

  // Glide there. A press or a scroll takes over at any time.
  glide(to: View, ms = 460) {
    cancelAnimationFrame(this.raf);
    const from = this.at;
    const target = { ...to, z: clampZoom(to.z) };
    if (ms === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return this.set(target);
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const k = ease(t);
      const z = from.z * (target.z / from.z) ** k;
      // The middle of the move keeps its path straight on screen while it zooms.
      const p = target.z === from.z ? k : (z - from.z) / (target.z - from.z);
      const wx = (v: View) => -v.x / v.z;
      const wy = (v: View) => -v.y / v.z;
      const q = target.z === from.z ? k : (p * target.z) / z;
      this.at = { z, x: -(wx(from) + (wx(target) - wx(from)) * q) * z, y: -(wy(from) + (wy(target) - wy(from)) * q) * z };
      if (t === 1) this.at = target;
      this.paint();
      if (t < 1) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  zoomTo(z: number) {
    const { w, h, left, top } = this.room();
    const px = left + w / 2;
    const py = top + h / 2;
    const k = clampZoom(z) / this.at.z;
    this.untouched = false;
    this.glide({ x: px - (px - this.at.x) * k, y: py - (py - this.at.y) * k, z }, 220);
  }

  // The part of the board nothing is on top of.
  room() {
    const r = this.board?.getBoundingClientRect();
    const { top, right, bottom, left } = this.insets;
    return { left, top, w: Math.max(200, (r?.width ?? 1200) - left - right), h: Math.max(200, (r?.height ?? 800) - top - bottom) };
  }

  // Every page at once. Long pages run off the bottom before they get too small to read.
  overview(all: Rect, ms?: number) {
    const { left, top, w, h } = this.room();
    const pad = 48;
    const wide = (w - pad * 2) / all.w;
    const both = Math.min(wide, (h - 76 - pad) / all.h);
    const z = Math.min(0.9, Math.max(both, Math.min(wide, 0.42)));
    const x = left + (w - all.w * z) / 2 - all.x * z;
    const y = top + Math.max(76, (h - all.h * z) / 2) - all.y * z;
    this.glide({ x, y, z }, ms);
  }

  // One page, from its top.
  page(r: Rect, ms?: number) {
    const { left, top, w } = this.room();
    const z = Math.min(1, (w - 64) / r.w);
    this.glide({ x: left + (w - r.w * z) / 2 - r.x * z, y: top + 64 - r.y * z, z }, ms);
  }

  // One block: only as much as it takes to see it well.
  reveal(block: Rect, page: Rect) {
    const { left, top, w, h } = this.room();
    const { x, y, z } = this.at;
    const readable = z >= 0.6;
    const nz = readable ? z : Math.min(1, (w - 64) / page.w);
    const sx = block.x * z + x;
    const sy = block.y * z + y;
    const fits = readable && sx >= left + 8 && sx + block.w * z <= left + w - 8 && sy >= top + 52 && (sy + block.h * z <= top + h - 24 || block.h * z > h * 0.7) && sy < top + h - 120;
    if (fits) return;
    const nh = block.h * nz;
    const middle = top + (nh > h - 140 ? 76 : (h - nh) / 2) - block.y * nz;
    // Near the top of its page, there's nothing above worth making room for.
    this.glide({ x: left + (w - page.w * nz) / 2 - page.x * nz, y: Math.min(middle, top + 64 - page.y * nz), z: nz });
  }

  // From the screen to the board's own measurements.
  toWorld(clientX: number, clientY: number) {
    const r = this.board?.getBoundingClientRect();
    return { x: (clientX - (r?.left ?? 0) - this.at.x) / this.at.z, y: (clientY - (r?.top ?? 0) - this.at.y) / this.at.z };
  }

  rectOf(el: Element): Rect {
    const r = el.getBoundingClientRect();
    const p = this.toWorld(r.left, r.top);
    return { ...p, w: r.width / this.at.z, h: r.height / this.at.z };
  }

  // Every page, and what comes after them.
  get all(): Rect {
    return { x: 0, y: 0, w: this.world?.offsetWidth || 1200, h: this.world?.offsetHeight || 800 };
  }

  frame(stepId: string): Rect | null {
    const el = this.board?.querySelector(`[data-frame="${stepId}"]`);
    return el ? this.rectOf(el) : null;
  }

  get el() {
    return this.board;
  }
}
