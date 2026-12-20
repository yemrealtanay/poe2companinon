/**
 * Item parsed from the PoE2 clipboard (Ctrl+C / Ctrl+Alt+C).
 *
 * PROVISIONAL: written from general knowledge of the format and tested only
 * against synthetic samples (fixtures/clipboard-items/synthetic-*.txt).
 * Anything the parser does not recognise is kept in `otherSections` so that
 * nothing is lost before real samples arrive.
 */

export type ItemRarity = 'Normal' | 'Magic' | 'Rare' | 'Unique' | 'Currency' | 'Gem' | 'Divination Card' | (string & {});

/**
 * `secondary`: a mod line in its own section outside the main prefix/suffix
 * block and without an annotation, e.g. a corruption enhancement.
 */
export type ModSource = 'implicit' | 'explicit' | 'rune' | 'enchant' | 'secondary';

/** Header line of an advanced (Ctrl+Alt+C) copy: `{ Prefix Modifier "Hale" (Tier: 4) — Life }`. */
export interface ModHeader {
  /** e.g. `Prefix`, `Suffix`, `Implicit`, `Unique`, `Corrupted`. */
  kind: string;
  name?: string;
  tier?: number;
  tags: string[];
  raw: string;
}

export interface ItemMod {
  /** Mod text with annotations and advanced ranges removed. */
  text: string;
  /** The line exactly as copied. */
  raw: string;
  source: ModSource;
  /** Extra annotations such as `fractured`, `desecrated`, `crafted`. */
  flags: string[];
  /** Numbers in `text`, in order (e.g. `Adds 21 to 36` → [21, 36]). */
  values: number[];
  /** Value ranges from an advanced copy, aligned with `values` where present. */
  ranges?: ([number, number] | null)[];
  header?: ModHeader;
}

export interface ItemProperty {
  name: string;
  /** Value text without the `(augmented)` marker; undefined for bare lines like weapon type. */
  value?: string;
  augmented: boolean;
}

export interface ItemRequirements {
  level?: number;
  str?: number;
  dex?: number;
  int?: number;
  /** Other requirement entries, e.g. class restrictions. */
  other?: Record<string, string>;
}

export interface ParsedItem {
  provisional: true;
  raw: string;
  /** True when the text contains Ctrl+Alt+C mod headers. */
  advanced: boolean;
  itemClass?: string;
  rarity?: ItemRarity;
  /** Name for rare/unique items; the full line for magic items; the base for normal/currency/gem. */
  name?: string;
  /** Base type. Undefined for magic items (cannot be separated without a base list). */
  base?: string;
  itemLevel?: number;
  quality?: number;
  stackSize?: { current: number; max: number };
  requirements: ItemRequirements;
  sockets?: { raw: string; count: number };
  properties: ItemProperty[];
  implicitMods: ItemMod[];
  /** The main prefix/suffix (or unique) mod block. */
  explicitMods: ItemMod[];
  /** Unannotated mod lines outside the main block (e.g. corruption enhancements). Not used for price searches. */
  secondaryMods: ItemMod[];
  runeMods: ItemMod[];
  enchantMods: ItemMod[];
  corrupted: boolean;
  unidentified: boolean;
  mirrored: boolean;
  /** Price note from a premium stash tab, e.g. `~price 2 divine`. */
  note?: string;
  /** Unique items: lore text. */
  flavourText?: string;
  /** Currency/gem description sections and anything else not recognised. */
  otherSections: string[][];
}
