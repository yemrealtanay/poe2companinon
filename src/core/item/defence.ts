import { zero, type Gear, type Resist, type Stat } from '../../shared/defence';
import type { ParsedItem } from './types';

export const defensiveSlots = ['Helm1','BodyArmour1','Gloves1','Boots1','Amulet1','Ring1','Ring2','Belt1','Offhand1'];
const flat: Record<string,Stat> = {
  'maximum life':'life','maximum energy shield':'es','evasion rating':'evasion','armour':'armour',
  'stun threshold':'stun', strength:'str', dexterity:'dex', intelligence:'int', spirit:'spirit',
};
const props: Record<string,Stat> = { armour:'armour', 'evasion rating':'evasion','energy shield':'es' };

export function defenceGear(p: ParsedItem): Gear {
  const stats = zero();
  const review: string[] = [];
  const local = new Set<Stat>();
  const lines: string[] = [];
  for (const prop of p.properties) {
    const k = props[prop.name.toLowerCase()];
    if (!k || !prop.value) continue;
    const value = Number(prop.value.replace(/,/g,''));
    if (!Number.isFinite(value)) continue;
    local.add(k);
    stats[k] += value;
  }
  for (const m of [...p.implicitMods,...p.explicitMods,...p.runeMods,...p.enchantMods,...p.secondaryMods]) {
    const t = m.text.toLowerCase().trim();
    lines.push(m.text);
    const v = m.values[0] ?? 0;
    const r = /^[+-]?\d+% to (.+) resistances?$/.exec(t)?.[1];
    if (r) {
      const names = r === 'all elemental' ? ['fire','cold','lightning'] : r.split(' and ');
      if (names.every(n => /^(fire|cold|lightning|chaos)$/.test(n))) {
        for (const n of names) stats[n as Resist] += v;
        continue;
      }
    }
    const name = /^[+-]?\d+ to (.+)$/.exec(t)?.[1];
    if (name === 'all attributes') {
      stats.str += v; stats.dex += v; stats.int += v;
      continue;
    }
    if (name && Object.hasOwn(flat,name)) {
      const k = flat[name]!;
      if (!local.has(k)) stats[k] += v;
      continue;
    }
    if (/^hits against you have \d+% reduced critical damage bonus$/.test(t)) { stats.crit += v; continue; }
    if (/^\d+% increased movement speed$/.test(t)) { stats.speed += v; continue; }
    if (/^\d+% increased (armour|energy shield|evasion rating)( and (armour|energy shield|evasion rating))?$/.test(t) &&
        t.split(' increased ')[1]!.split(' and ').every(s => local.has(props[s]!))) continue;
    if (/resist|defence|armour|evasion|energy shield|maximum life|stun|damage taken|immune|block|critical damage bonus against|less damage|avoid/.test(t)) review.push(m.text);
  }
  const required = (['level','str','dex','int'] as const).flatMap(k =>
    p.requirements[k] ? [k.toUpperCase() + ' ' + p.requirements[k]] : []).join(' · ');
  const g: Gear = { required, itemClass: p.itemClass?.toLowerCase() ?? '', name:p.name ?? p.base ?? '?', unique:p.rarity === 'Unique', stats, review, lines };
  if (p.requirements.level !== undefined) g.level = p.requirements.level;
  return g;
}
