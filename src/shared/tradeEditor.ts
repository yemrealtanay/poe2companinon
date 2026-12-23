import type { ParsedItem, ItemMod } from '../core/item/types';

export type Bounds = { min?: number; max?: number };
export type Choice = Bounds & { enabled: boolean };
export type CustomTrade = { countMin?:number; exactBase?:boolean; instantOnly?:boolean; rows: Choice[]; currency: string; price: Bounds };
export const currencies = ['', 'divine', 'exalted', 'chaos'];
export function validBounds(b: Bounds): boolean {
  return !!b && [b.min,b.max].every(n => n === undefined || Number.isFinite(n)) &&
    (b.min === undefined || b.max === undefined || b.min <= b.max);
}
export interface EditorRow {
  label: string;
  parts: { source: string; value: number; enabled: boolean }[];
  enabled: boolean;
  numeric: boolean;
  mod?: ItemMod;
}
export function editorRows(p: ParsedItem): EditorRow[] {
  if (!['Rare','Unique','Magic'].includes(p.rarity ?? '') || p.unidentified) return [];
  const rows: EditorRow[] = [];
  const life: EditorRow = {label:'Total Life',parts:[],enabled:false,numeric:true};
  for (const m of [...p.explicitMods,...p.implicitMods,...p.secondaryMods,...p.enchantMods,...p.runeMods]) {
    const source = m.header?.kind || m.source;
    const enabled = m.source === 'explicit' && p.rarity !== 'Unique';
    if (/^\+?\d+ to maximum Life$/i.test(m.text)) {
      const active = m.source !== 'rune' && p.rarity !== 'Unique';
      life.parts.push({source,value:m.values[0] ?? parseInt(m.text),enabled:active});
      life.enabled ||= active;
    } else rows.push({label:source+' · '+m.text,enabled,numeric:!!m.values.length,mod:m,parts:[]});
  }
  if (life.parts.length) rows.unshift(life);
  return rows;
}
