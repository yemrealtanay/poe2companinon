import type {
  BulkTradeRequest,
  ClientLogEvent,
  LineMeta,
  TradeRequest,
  WhisperEvent,
} from './events';

/**
 * `2026/12/20 12:17:43 2313093 2caa05ff [DEBUG Client 11616] <message>`
 * The 4th column is a source hash; we do not need it.
 */
const LINE_RE =
  /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2}) (\d+) [0-9a-fA-F]+ \[(\w+) Client (\d+)\] (.*)$/;

const ZONE_RE = /^Generating level (\d+) area "([^"]+)" with seed (\d+)/;
const SCENE_RE = /^\[SCENE\] Set Source \[(.*)\]$/;
const BUILD_PLANNER_RE = /^\[BuildPlanner\] Successfully loaded build '(?:file:)?(.+)'$/;
const WHISPER_RE = /^@(From|To) (?:<([^>]*)> )?([^:]+): (.*)$/;

// System messages are prefixed with ": " (no speaker). Chat lines (`#Name:`,
// `$Name:`, `&Name:`, `%Name:`) and NPC dialogue (`Doryani: …`) never match these.
const LEVEL_UP_RE = /^: (.+) \(([^()]+)\) is now level (\d+)$/;
const DEATH_RE = /^: (.+) has been slain\.$/;
const IDENTIFIED_RE = /^: (\d+) Items? identified$/;
const JOINED_RE = /^: (.+) has joined the area\.$/;
const LEFT_RE = /^: (.+) has left the area\.$/;
const AFK_ON_RE = /^: AFK mode is now ON\.(?: Autoreply "(.*)")?$/;
const AFK_OFF_RE = /^: AFK mode is now OFF\.$/;

const TRADE_ITEM_RE =
  /^Hi, I would like to buy your (.+?)(?: listed for ([\d.]+) (.+?))? in (.+?) \(stash tab "(.*)"; position: left (\d+), top (\d+)\)\.?(?: (.*))?$/;
/** Same template without the stash part: the league runs to the end of the message. */
const TRADE_ITEM_NO_STASH_RE = /^Hi, I would like to buy your (.+?)(?: listed for ([\d.]+) (.+?))? in (.+?)\.?$/;
const TRADE_BULK_RE =
  /^Hi, I'd like to buy your ([\d.]+) (.+?) for my ([\d.]+) (.+?) in (.+?)\.(?: (.*))?$/;

/** Scene names that carry no information. */
const IGNORED_SCENES = new Set(['(null)', '(unknown)', '']);

export interface ParseOptions {
  /** Include scene events for `(null)`/`(unknown)` sources. Default false. */
  keepEmptyScenes?: boolean;
}

/** Remove BOM and trailing CR/LF from a raw line. */
export function cleanLine(line: string): string {
  let s = line;
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  return s.replace(/[\r\n]+$/, '');
}

export function parseLineMeta(line: string): { meta: LineMeta; message: string } | null {
  const m = LINE_RE.exec(cleanLine(line));
  if (!m) return null;
  const [, y, mo, d, h, mi, s, uptime, level, pid, message] = m as unknown as string[];
  return {
    meta: {
      timestamp: `${y}/${mo}/${d} ${h}:${mi}:${s}`,
      date: new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)),
      uptimeMs: Number(uptime),
      logLevel: level!,
      pid: Number(pid),
    },
    message: message!,
  };
}

/** Parse one Client.txt line. Returns null for noise and unknown lines. */
export function parseClientLogLine(line: string, opts: ParseOptions = {}): ClientLogEvent | null {
  const parsed = parseLineMeta(line);
  if (!parsed) return null;
  const { meta } = parsed;
  // Some messages carry trailing spaces (e.g. guild join lines).
  const msg = parsed.message.replace(/\s+$/, '');

  let m: RegExpExecArray | null;

  if ((m = ZONE_RE.exec(msg))) {
    return { ...meta, type: 'zone_generated', areaLevel: Number(m[1]), areaId: m[2]!, seed: Number(m[3]) };
  }
  if ((m = SCENE_RE.exec(msg) ?? /^: You have entered (.+)\.$/.exec(msg))) {
    const name = m[1]!;
    if (!opts.keepEmptyScenes && IGNORED_SCENES.has(name)) return null;
    return { ...meta, type: 'scene', name };
  }
  if ((m = BUILD_PLANNER_RE.exec(msg))) {
    const rawPath = m[1]!;
    const decoded = safeDecode(rawPath);
    const path = decoded.replace(/\//g, '\\');
    const fileName = decoded.split('/').pop() ?? decoded;
    return { ...meta, type: 'build_planner_loaded', rawPath, path, fileName };
  }
  if (msg.startsWith('@')) {
    return parseWhisper(meta, msg);
  }
  if (!msg.startsWith(': ')) return null;

  if ((m = LEVEL_UP_RE.exec(msg))) {
    return { ...meta, type: 'level_up', character: m[1]!, characterClass: m[2]!, level: Number(m[3]) };
  }
  if ((m = DEATH_RE.exec(msg))) return { ...meta, type: 'death', character: m[1]! };
  if ((m = IDENTIFIED_RE.exec(msg))) return { ...meta, type: 'items_identified', count: Number(m[1]) };
  if (msg === ': Trade accepted.') return { ...meta, type: 'trade_accepted' };
  if (msg === ': Trade cancelled.') return { ...meta, type: 'trade_cancelled' };
  if ((m = AFK_ON_RE.exec(msg))) {
    return m[1] !== undefined ? { ...meta, type: 'afk', on: true, autoreply: m[1] } : { ...meta, type: 'afk', on: true };
  }
  if (AFK_OFF_RE.test(msg)) return { ...meta, type: 'afk', on: false };
  if ((m = JOINED_RE.exec(msg))) return { ...meta, type: 'player_joined', player: m[1]! };
  if ((m = LEFT_RE.exec(msg))) return { ...meta, type: 'player_left', player: m[1]! };

  return null;
}

function parseWhisper(meta: LineMeta, msg: string): WhisperEvent | null {
  const m = WHISPER_RE.exec(msg);
  if (!m) return null;
  const direction = m[1] === 'From' ? 'from' : 'to';
  const event: WhisperEvent = {
    ...meta,
    type: 'whisper',
    direction,
    player: m[3]!.trim(),
    message: m[4]!,
  };
  if (m[2] !== undefined) event.guildTag = m[2];
  const trade = parseTradeRequest(event.message);
  if (trade) event.trade = trade;
  return event;
}

/** Parse the trade-site whisper templates. Returns undefined for ordinary chat. */
export function parseTradeRequest(message: string): TradeRequest | BulkTradeRequest | undefined {
  let m = TRADE_ITEM_RE.exec(message) ?? TRADE_ITEM_NO_STASH_RE.exec(message);
  if (m) {
    const itemText = m[1]!;
    const req: TradeRequest = { kind: 'item', itemText, league: m[4]! };
    const comma = itemText.indexOf(', ');
    if (comma > 0) {
      req.itemName = itemText.slice(0, comma);
      req.base = itemText.slice(comma + 2);
    } else {
      req.base = itemText;
    }
    if (m[2] !== undefined) {
      req.price = Number(m[2]);
      req.currency = m[3]!;
    }
    if (m[5] !== undefined) {
      req.stashTab = m[5];
      req.position = { left: Number(m[6]), top: Number(m[7]) };
    }
    if (m[8]) req.extra = m[8];
    return req;
  }
  m = TRADE_BULK_RE.exec(message);
  if (m) {
    const req: BulkTradeRequest = {
      kind: 'bulk',
      wantAmount: Number(m[1]),
      wantItem: m[2]!,
      offerAmount: Number(m[3]),
      offerItem: m[4]!,
      league: m[5]!,
    };
    if (m[6]) req.extra = m[6];
    return req;
  }
  return undefined;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Parse a whole text blob (e.g. a fixture), splitting on CRLF or LF. */
export function parseClientLog(text: string, opts: ParseOptions = {}): ClientLogEvent[] {
  const out: ClientLogEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const ev = parseClientLogLine(line, opts);
    if (ev) out.push(ev);
  }
  return out;
}
