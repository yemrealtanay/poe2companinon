import { open } from 'node:fs/promises';
import { parseClientLogLine } from './parser';

// Search backwards without replaying old events or loading the entire client log.
export async function lastLevel(path: string, name: string) {
  const file = await open(path, 'r');
  try {
    let end = (await file.stat()).size;
    const block = Buffer.alloc(256 * 1024);
    let suffix = Buffer.alloc(0);
    while (end > 0) {
      const length = Math.min(end, block.length);
      end -= length;
      const { bytesRead } = await file.read(block, 0, length, end);
      if (bytesRead !== length) return;
      const data = Buffer.concat([block.subarray(0, length), suffix]);
      const start = end ? data.indexOf(10) + 1 : 0;
      if (!start && end) {
        suffix = Buffer.from(data.subarray(0, 4096));
        continue;
      }
      suffix = data.subarray(0, Math.min(start,4096));
      for (const line of data.toString('utf8', start).split(/\r?\n/).reverse()) {
        if (!line.includes(' is now level ')) continue;
        const event = parseClientLogLine(line);
        if (event?.type === 'level_up' && event.character.toLowerCase() === name.toLowerCase()) return event;
      }
    }
  } finally {
    await file.close();
  }
}
