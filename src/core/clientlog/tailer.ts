import { EventEmitter } from 'node:events';
import { promises as fsp } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';

export interface TailerOptions {
  path: string;
  /** How many bytes to read back from the end at start. Default 256 KiB. */
  initialBytes?: number;
  /** Poll interval in ms. Default 500. Polling is used because fs.watch is unreliable for a file the game keeps open on Windows. */
  pollMs?: number;
  /** Max bytes read per poll, so a huge append cannot block the process. Default 4 MiB. */
  maxReadBytes?: number;
}

export interface LineInfo {
  /** True for lines read from the existing tail at start, false for new appends. */
  backfill: boolean;
}

export interface TailerEvents {
  line: [line: string, info: LineInfo];
  /** The file was truncated or replaced; reading restarts from its start. */
  reset: [];
  /** The file is missing or unreadable. The tailer keeps retrying. */
  error: [err: Error];
}

/**
 * Follows a growing text file (Client.txt, ~30 MB) from its end.
 *
 * - Reads only the last `initialBytes` at start; the first partial line of that window is dropped.
 * - Polls for appended bytes and emits complete lines only (a trailing partial line waits for its newline).
 * - Handles CRLF, a UTF-8 BOM and multi-byte characters split across reads.
 * - Restarts from the beginning if the file shrinks (truncated or replaced).
 */
export class LogTailer extends EventEmitter<TailerEvents> {
  readonly path: string;
  private readonly initialBytes: number;
  private readonly pollMs: number;
  private readonly maxReadBytes: number;
  private position = 0;
  private pending = '';
  private decoder = new StringDecoder('utf8');
  private timer: NodeJS.Timeout | null = null;
  private polling = false;
  private started = false;
  private lastErrorCode: string | null = null;

  constructor(opts: TailerOptions) {
    super();
    this.path = opts.path;
    this.initialBytes = opts.initialBytes ?? 256 * 1024;
    this.pollMs = opts.pollMs ?? 500;
    this.maxReadBytes = opts.maxReadBytes ?? 4 * 1024 * 1024;
  }

  /** Current read offset in bytes (for tests and diagnostics). */
  get offset(): number {
    return this.position;
  }

  /** Read the initial tail and begin following. Pass `follow: false` to only read the tail once. */
  async start(follow = true): Promise<void> {
    if (this.started) return;
    this.started = true;
    await this.readInitial();
    if (follow) this.schedule();
  }

  stop(): void {
    this.started = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    if (!this.started) return;
    this.timer = setTimeout(() => {
      void this.poll().finally(() => this.schedule());
    }, this.pollMs);
    this.timer.unref?.();
  }

  private async readInitial(): Promise<void> {
    let size: number;
    try {
      size = (await fsp.stat(this.path)).size;
    } catch (err) {
      this.reportError(err);
      this.position = 0;
      return;
    }
    const start = Math.max(0, size - this.initialBytes);
    this.position = start;
    this.pending = '';
    this.decoder = new StringDecoder('utf8');
    const dropFirst = start > 0;
    await this.readRange(start, size, true, dropFirst);
  }

  /** Check for appended data once. Called by the poll loop; public so tests can drive it. */
  async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      let size: number;
      try {
        size = (await fsp.stat(this.path)).size;
      } catch (err) {
        this.reportError(err);
        return;
      }
      this.lastErrorCode = null;
      if (size < this.position) {
        this.position = 0;
        this.pending = '';
        this.decoder = new StringDecoder('utf8');
        this.emit('reset');
      }
      if (size > this.position) {
        await this.readRange(this.position, size, false, false);
      }
    } finally {
      this.polling = false;
    }
  }

  private async readRange(from: number, to: number, backfill: boolean, dropFirstLine: boolean): Promise<void> {
    let handle: fsp.FileHandle;
    try {
      handle = await fsp.open(this.path, 'r');
    } catch (err) {
      this.reportError(err);
      return;
    }
    try {
      let pos = from;
      let dropping = dropFirstLine;
      while (pos < to) {
        const len = Math.min(this.maxReadBytes, to - pos);
        const buf = Buffer.allocUnsafe(len);
        const { bytesRead } = await handle.read(buf, 0, len, pos);
        if (bytesRead === 0) break;
        pos += bytesRead;
        let text = this.pending + this.decoder.write(buf.subarray(0, bytesRead));
        if (dropping) {
          const nl = text.indexOf('\n');
          if (nl === -1) {
            this.pending = '';
            continue;
          }
          text = text.slice(nl + 1);
          dropping = false;
        }
        const parts = text.split('\n');
        this.pending = parts.pop() ?? '';
        for (const raw of parts) {
          const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
          if (line.length === 0) continue;
          this.emit('line', stripBom(line), { backfill });
        }
      }
      this.position = pos;
    } finally {
      await handle.close();
    }
  }

  private reportError(err: unknown): void {
    const e = err instanceof Error ? err : new Error(String(err));
    const code = (e as NodeJS.ErrnoException).code ?? e.message;
    // Report each distinct failure once, not on every poll.
    if (code === this.lastErrorCode) return;
    this.lastErrorCode = code;
    if (this.listenerCount('error') > 0) this.emit('error', e);
  }
}

function stripBom(s: string): string {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}
