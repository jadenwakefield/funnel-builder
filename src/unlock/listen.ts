// The listen gate: counts seconds of the snippet actually played. Fed the
// audio's currentTime on every timeupdate. Forward steps of up to 1.5 s count
// (timeupdate fires every 0.25 s or so; a slow phone can lag); bigger jumps
// and backward jumps are seeks and don't. Pure, so it's unit tested.

const MAX_STEP = 1.5;

export class ListenTracker {
  listened = 0;
  done = false;
  private last: number | null = null;
  private readonly required: number;

  constructor(required: number) {
    this.required = required;
  }

  update(t: number): void {
    if (this.last !== null) {
      const step = t - this.last;
      if (step > 0 && step <= MAX_STEP) this.listened += step;
    }
    this.last = t;
    if (this.listened >= this.required) this.done = true;
  }

  // A snippet shorter than `required` unlocks once it has been played through.
  ended(duration: number): void {
    if (Number.isFinite(duration) && this.listened >= Math.min(this.required, duration) - 1) this.done = true;
  }
}
