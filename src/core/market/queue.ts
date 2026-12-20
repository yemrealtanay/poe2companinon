/**
 * One price lookup at a time, newest first.
 *
 * Every lookup is at least two trade requests with a pause between them, so
 * copying several items in a row used to queue them oldest-first and the item
 * the player is looking at got its price last. Here the newest waiting job
 * runs next, and an automatic lookup drops the older automatic ones that have
 * not started yet (those items can be priced later with the button).
 */
export interface PriceJob {
  id: number;
  /** Started by the "price on capture" setting rather than a click. */
  auto: boolean;
  run(): Promise<void>;
  /** Called instead of `run` when the job is dropped. */
  cancel(): void;
}

export class PriceQueue {
  private waiting: PriceJob[] = [];
  private running = false;

  get size(): number {
    return this.waiting.length + (this.running ? 1 : 0);
  }

  add(job: PriceJob): void {
    this.waiting.push(job);
    void this.pump();
  }

  /** Cancel waiting automatic jobs except `keepId`; returns how many were dropped. */
  dropAuto(keepId?: number): number {
    const dropped = this.waiting.filter((j) => j.auto && j.id !== keepId);
    if (dropped.length === 0) return 0;
    this.waiting = this.waiting.filter((j) => !dropped.includes(j));
    for (const j of dropped) j.cancel();
    return dropped.length;
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (let job = this.waiting.pop(); job; job = this.waiting.pop()) {
        try {
          await job.run();
        } catch {
          // the job reports its own errors
        }
      }
    } finally {
      this.running = false;
    }
  }
}
