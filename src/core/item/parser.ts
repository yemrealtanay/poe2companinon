import type { ItemMod, ItemProperty, ItemRequirements, ModHeader, ModSource, ParsedItem } from './types';

/**
 * PROVISIONAL parser for PoE2 clipboard item text.
 * See ./types.ts. Replace the synthetic fixtures with real copies before relying on edge cases.
 */

const SEPARATOR = /^-{8,}$/;
const FLAG_LINES = new Set(['Corrupted', 'Unidentified', 'Mirrored', 'Split', 'Unmodifiable', 'Fractured Item', 'Synthesised Item', 'Sanctified']);
const EQUIPMENT_RARITIES = new Set(['Normal', 'Magic', 'Rare', 'Unique']);
const SOURCE_ANNOTATIONS: Record<string, ModSource> = { implicit: 'implicit', rune: 'rune', enchant: 'enchant' };
/** Trailing `(word)` annotations we strip from mod lines. */
const ANNOTATION_RE = /\s+\(([a-z][a-z ]*)\)$/;
/** Trailing note after a dash, e.g. `-50% … Resistances — Unscalable Value`. */
const DASH_NOTE_RE = /\s+[—–]\s+([A-Za-z][A-Za-z ]*?)\s*$/;
const RANGE_AFTER_NUMBER_RE = /(-?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g;
const NUMBER_RE = /-?\d+(?:\.\d+)?/g;

export function looksLikeItemText(text: string): boolean {
  return /^(Item Class|Rarity): /m.test(text) && /^Rarity: /m.test(text);
}

function splitSections(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.replace(/\s+$/, ''));
  const sections: string[][] = [[]];
  for (const line of lines) {
    if (SEPARATOR.test(line)) {
      sections.push([]);
      continue;
    }
    if (line.length === 0) continue;
    sections[sections.length - 1]!.push(line);
  }
  return sections.filter((s) => s.length > 0);
}

export function parseModHeader(line: string): ModHeader | undefined {
  const m = /^\{\s*(.+?)\s*\}$/.exec(line);
  if (!m) return undefined;
  const body = m[1]!;
  const [left, tagPart] = body.split(/\s+[—–-]\s+/, 2) as [string, string | undefined];
  const kindMatch = /^(\w+)(?: Modifier)?/.exec(left);
  const header: ModHeader = {
    kind: kindMatch?.[1] ?? left,
    tags: tagPart ? tagPart.split(',').map((t) => t.trim()).filter(Boolean) : [],
    raw: line,
  };
  const name = /"([^"]+)"/.exec(left);
  if (name) header.name = name[1];
  const tier = /\((?:Tier|Rank): (\d+)\)/.exec(left);
  if (tier) header.tier = Number(tier[1]);
  return header;
}

function parseModLine(raw: string, defaultSource: ModSource, header?: ModHeader): ItemMod {
  let text = raw;
  const flags: string[] = [];
  let source = defaultSource;
  let m: RegExpExecArray | null;
  while ((m = ANNOTATION_RE.exec(text) ?? DASH_NOTE_RE.exec(text))) {
    const ann = m[1]!.toLowerCase();
    if (SOURCE_ANNOTATIONS[ann]) source = SOURCE_ANNOTATIONS[ann]!;
    else flags.unshift(ann);
    text = text.slice(0, m.index);
  }
  const ranges: ([number, number] | null)[] = [];
  let hasRange = false;
  text = text.replace(RANGE_AFTER_NUMBER_RE, (_all, v: string, lo: string, hi: string) => {
    hasRange = true;
    ranges.push([Number(lo), Number(hi)]);
    return v;
  });
  const values = (text.match(NUMBER_RE) ?? []).map(Number);
  const mod: ItemMod = { text, raw, source, flags, values };
  if (hasRange) mod.ranges = ranges;
  if (header) mod.header = header;
  return mod;
}

/** Parse a section of mod lines; advanced `{ … }` headers apply to the lines below them. */
function parseModSection(lines: string[], defaultSource: ModSource): ItemMod[] {
  const out: ItemMod[] = [];
  let header: ModHeader | undefined;
  for (const line of lines) {
    const h = parseModHeader(line);
    if (h) {
      header = h;
      continue;
    }
    out.push(parseModLine(line, defaultSource, header));
  }
  return out;
}

/** Source shared by every mod line of a section, or undefined if mixed/none. */
function sectionAnnotationSource(lines: string[]): ModSource | undefined {
  const modLines = lines.filter((l) => !parseModHeader(l));
  if (modLines.length === 0) return undefined;
  let found: ModSource | undefined;
  for (const l of modLines) {
    const mod = parseModLine(l, 'explicit');
    if (mod.source === 'explicit') return undefined;
    if (found && found !== mod.source) return undefined;
    found = mod.source;
  }
  return found;
}

function parseRequirements(lines: string[]): ItemRequirements {
  const req: ItemRequirements = {};
  const set = (key: string, value: string) => {
    const n = Number(value.replace(/\s*\((augmented|unmet)\)/g, ''));
    const k = key.toLowerCase();
    if (k === 'level') req.level = n;
    else if (k === 'str' || k === 'strength') req.str = n;
    else if (k === 'dex' || k === 'dexterity') req.dex = n;
    else if (k === 'int' || k === 'intelligence') req.int = n;
    else (req.other ??= {})[key] = value;
  };
  for (const line of lines) {
    const clean = line.replace(/\s*\((augmented|unmet)\)/g, '');
    // PoE2: "Requires: Level 79, 152 Str, 52 Dex"
    const single = /^Requires:\s*(.+)$/.exec(clean);
    if (single) {
      for (const part of single[1]!.split(',').map((p) => p.trim())) {
        let m = /^Level (\d+)$/.exec(part);
        if (m) {
          set('level', m[1]!);
          continue;
        }
        m = /^(\d+) (\w+)$/.exec(part);
        if (m) set(m[2]!, m[1]!);
        else (req.other ??= {})[part] = part;
      }
      continue;
    }
    // PoE1-style block: "Requirements:" then "Level: 68", "Str: 120"
    const kv = /^(\w+): (.+)$/.exec(clean);
    if (kv) set(kv[1]!, kv[2]!);
  }
  return req;
}

function parseProperty(line: string): ItemProperty {
  const augmented = /\(augmented\)/.test(line);
  const clean = line.replace(/\s*\(augmented\)/g, '');
  const m = /^([^:]+):\s*(.*)$/.exec(clean);
  if (!m) return { name: clean, augmented };
  return { name: m[1]!, value: m[2]!, augmented };
}

/**
 * Parse clipboard text from Ctrl+C / Ctrl+Alt+C. Returns null when the text is not an item.
 */
export function parseItemText(text: string): ParsedItem | null {
  if (!looksLikeItemText(text)) return null;
  const sections = splitSections(text);
  const header = sections.shift() ?? [];

  const item: ParsedItem = {
    provisional: true,
    raw: text,
    advanced: /^\{.*\}$/m.test(text),
    requirements: {},
    properties: [],
    implicitMods: [],
    explicitMods: [],
    secondaryMods: [],
    runeMods: [],
    enchantMods: [],
    corrupted: false,
    unidentified: false,
    mirrored: false,
    otherSections: [],
  };

  const nameLines: string[] = [];
  for (const line of header) {
    const m = /^(Item Class|Rarity): (.+)$/.exec(line);
    if (m?.[1] === 'Item Class') item.itemClass = m[2];
    else if (m?.[1] === 'Rarity') item.rarity = m[2];
    else nameLines.push(line);
  }

  let seenItemLevel = false;
  let sawProperties = false;
  /** Unclassified sections after the item level, resolved after the loop. */
  const modSections: string[][] = [];
  const isEquipment = item.rarity !== undefined && EQUIPMENT_RARITIES.has(item.rarity);

  sections.forEach((lines, idx) => {
    const first = lines[0]!;

    if (lines.every((l) => FLAG_LINES.has(l))) {
      for (const l of lines) {
        if (l === 'Corrupted') item.corrupted = true;
        else if (l === 'Unidentified') item.unidentified = true;
        else if (l === 'Mirrored') item.mirrored = true;
      }
      return;
    }
    if (/^Requires:|^Requirements:/.test(first)) {
      item.requirements = parseRequirements(lines);
      return;
    }
    if (/^Item Level: \d+/.test(first)) {
      item.itemLevel = Number(/\d+/.exec(first)![0]);
      seenItemLevel = true;
      if (lines.length > 1) item.otherSections.push(lines.slice(1));
      return;
    }
    if (/^Sockets: /.test(first) && lines.length === 1) {
      const raw = first.slice('Sockets: '.length).trim();
      item.sockets = { raw, count: (raw.match(/[A-Za-z]/g) ?? []).length };
      return;
    }
    if (/^Stack Size: /.test(first)) {
      const m = /^Stack Size: ([\d,.\s]+)\/([\d,.\s]+)/.exec(first);
      if (m) item.stackSize = { current: toInt(m[1]!), max: toInt(m[2]!) };
      if (lines.length > 1) item.otherSections.push(lines.slice(1));
      return;
    }
    if (/^Note: /.test(first) && lines.length === 1) {
      item.note = first.slice('Note: '.length);
      return;
    }

    const annotated = sectionAnnotationSource(lines);
    if (annotated) {
      const mods = parseModSection(lines, annotated);
      if (annotated === 'implicit') item.implicitMods.push(...mods);
      else if (annotated === 'rune') item.runeMods.push(...mods);
      else item.enchantMods.push(...mods);
      return;
    }

    // First section after the header, before item level: item properties.
    if (idx === 0 && !seenItemLevel && !sawProperties) {
      sawProperties = true;
      item.properties = lines.map(parseProperty);
      return;
    }

    if (isEquipment && seenItemLevel) {
      modSections.push(lines);
      return;
    }
    item.otherSections.push(lines);
  });

  if (modSections.length > 0) resolveModSections(item, modSections);

  // Names
  const rarity = item.rarity;
  if (nameLines.length >= 2) {
    item.name = nameLines[0];
    item.base = nameLines[nameLines.length - 1];
  } else if (nameLines.length === 1) {
    const only = nameLines[0]!;
    item.name = only;
    if (rarity !== 'Magic') item.base = rarity === 'Normal' ? only.replace(/^Superior /, '') : only;
  }

  const quality = item.properties.find((p) => p.name === 'Quality');
  if (quality?.value) {
    const q = /[+-]?(\d+)/.exec(quality.value);
    if (q) item.quality = Number(q[1]);
  }

  return item;
}

const MAIN_HEADER_KINDS = new Set(['prefix', 'suffix', 'unique']);

/** Lines without any digit and without a leading `{` header: likely unique lore text. */
const looksLikeFlavour = (lines: string[]) => lines.every((l) => !/\d/.test(l) && !parseModHeader(l));

/**
 * Decide which unclassified sections are the main mod block. The game can put
 * other unannotated lines in their own sections (e.g. a corruption
 * enhancement above the prefixes), so the first section is not enough:
 *  - advanced copy: sections whose headers are Prefix/Suffix/Unique;
 *  - otherwise: the longest section (the later one on a tie).
 * Unique lore text (last section, no digits) becomes flavourText. Everything
 * else is kept as secondary mods so no line is dropped.
 */
function resolveModSections(item: ParsedItem, sections: string[][]): void {
  const rest = [...sections];
  if (item.rarity === 'Unique' && rest.length > 1 && looksLikeFlavour(rest[rest.length - 1]!)) {
    item.flavourText = rest.pop()!.join('\n');
  }
  if (item.unidentified) {
    item.otherSections.push(...rest);
    return;
  }
  let main: string[][];
  const headed = rest.filter((lines) =>
    lines.some((l) => {
      const h = parseModHeader(l);
      return h !== undefined && MAIN_HEADER_KINDS.has(h.kind.toLowerCase());
    }),
  );
  if (headed.length > 0) {
    main = headed;
  } else {
    let best = rest[0]!;
    for (const lines of rest) if (lines.length >= best.length) best = lines;
    main = [best];
  }
  for (const lines of rest) {
    if (main.includes(lines)) item.explicitMods.push(...parseModSection(lines, 'explicit'));
    else if (item.rarity === 'Unique' && item.flavourText === undefined && looksLikeFlavour(lines)) item.flavourText = lines.join('\n');
    else item.secondaryMods.push(...parseModSection(lines, 'secondary'));
  }
}

function toInt(s: string): number {
  return Number(s.replace(/[,.\s]/g, ''));
}
