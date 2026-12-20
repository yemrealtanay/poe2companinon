import { appendFileSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync, writeSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LogTailer, parseClientLogLine } from '../src/core/clientlog';

const NOISE =
  '2026/12/20 12:00:00 1234567 cb3a8d0a [CRIT Client 11616] GetArtVariationItemInternal failed trying to access data from index 3 of skill art data (explosive_shot:0)\r\n';

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tailer-'));
  file = join(dir, 'Client.txt');
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function collect(t: LogTailer) {
  const lines: { line: string; backfill: boolean }[] = [];
  t.on('line', (line, info) => lines.push({ line, backfill: info.backfill }));
  return lines;
}

describe('LogTailer', () => {
  it('reads only the tail of a ~30 MB file, then follows appends', async () => {
    // Build a 30 MB file of CRLF noise, ending with a real event.
    const fd = openSync(file, 'w');
    writeSync(fd, '\uFEFF');
    const chunk = NOISE.repeat(8000);
    let written = 0;
    while (written < 30 * 1024 * 1024) {
      writeSync(fd, chunk);
      written += Buffer.byteLength(chunk);
    }
    writeSync(fd, '2026/12/20 12:00:01 1 3ef23181 [INFO Client 11616] : Aiculiccius (Witchhunter) is now level 85\r\n');
    closeSync(fd);

    const t = new LogTailer({ path: file, initialBytes: 64 * 1024, pollMs: 10_000 });
    const lines = collect(t);
    await t.start(false);
    // ~64 KiB / ~150 bytes per line
    expect(lines.length).toBeGreaterThan(300);
    expect(lines.length).toBeLessThan(500);
    expect(lines.every((l) => l.backfill)).toBe(true);
    // No partial first line, no CR left over.
    expect(lines.every((l) => /^\d{4}\//.test(l.line) && !l.line.endsWith('\r'))).toBe(true);
    expect(parseClientLogLine(lines.at(-1)!.line)).toMatchObject({ type: 'level_up', level: 85 });

    appendFileSync(file, '2026/12/20 12:00:02 2 3ef23181 [INFO Client 11616] : Aiculiccius has been slain.\r\n');
    await t.poll();
    expect(lines.at(-1)).toEqual({
      line: '2026/12/20 12:00:02 2 3ef23181 [INFO Client 11616] : Aiculiccius has been slain.',
      backfill: false,
    });
    t.stop();
  });

  it('waits for the newline before emitting a partial line', async () => {
    writeFileSync(file, 'line one\n');
    const t = new LogTailer({ path: file, pollMs: 10_000 });
    const lines = collect(t);
    await t.start(false);
    expect(lines.map((l) => l.line)).toEqual(['line one']);

    appendFileSync(file, 'half a li');
    await t.poll();
    expect(lines).toHaveLength(1);
    appendFileSync(file, 'ne\r\n');
    await t.poll();
    expect(lines.map((l) => l.line)).toEqual(['line one', 'half a line']);
  });

  it('keeps multi-byte characters intact across reads', async () => {
    writeFileSync(file, '');
    const t = new LogTailer({ path: file, pollMs: 10_000, maxReadBytes: 3 });
    const lines = collect(t);
    await t.start(false);
    appendFileSync(file, 'Hoparlör ğüşıöç\n');
    await t.poll();
    expect(lines.map((l) => l.line)).toEqual(['Hoparlör ğüşıöç']);
  });

  it('strips the BOM when the whole file is read', async () => {
    writeFileSync(file, '\uFEFFfirst\nsecond\n');
    const t = new LogTailer({ path: file });
    const lines = collect(t);
    await t.start(false);
    expect(lines.map((l) => l.line)).toEqual(['first', 'second']);
  });

  it('restarts from the beginning when the file is truncated', async () => {
    writeFileSync(file, 'aaaaaaaaaa\nbbbbbbbbbb\n');
    const t = new LogTailer({ path: file });
    const lines = collect(t);
    let resets = 0;
    t.on('reset', () => resets++);
    await t.start(false);
    writeFileSync(file, 'new\n');
    await t.poll();
    expect(resets).toBe(1);
    expect(lines.at(-1)?.line).toBe('new');
  });

  it('reports a missing file once and picks it up when it appears', async () => {
    const t = new LogTailer({ path: file });
    const errors: Error[] = [];
    t.on('error', (e) => errors.push(e));
    const lines = collect(t);
    await t.start(false);
    await t.poll();
    await t.poll();
    expect(errors).toHaveLength(1);
    writeFileSync(file, 'hello\n');
    await t.poll();
    expect(lines.map((l) => l.line)).toEqual(['hello']);
  });

  it('follows appends with its own poll loop', async () => {
    writeFileSync(file, '');
    const t = new LogTailer({ path: file, pollMs: 20 });
    const lines = collect(t);
    await t.start();
    appendFileSync(file, 'tick\n');
    await new Promise((r) => setTimeout(r, 150));
    t.stop();
    expect(lines.map((l) => l.line)).toEqual(['tick']);
    expect(readFileSync(file, 'utf8')).toBe('tick\n');
  });
});
