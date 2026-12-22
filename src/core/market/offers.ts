import type { Trade2Listing } from './trade2';
import type { Offer, SearchSpec } from '../../shared/upgrades';
import { defenceGear } from '../item/defence';
import { parseItemText } from '../item/parser';

/** Trade returns both plain strings and {description} with [keyword|display] markup. */
export function tradeText(value:unknown):string {
  const text = value && typeof value==='object' && 'description' in value ? value.description : value;
  return typeof text==='string' ? text.replace(/\[(?:[^\]|]+\|)?([^\]]+)\]/g,'$1').trim() : '';
}

function fields(raw:unknown):string[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(field=>{
    const name=tradeText(field?.name);
    const value=field?.values?.[0]?.[0];
    return name && typeof value==='string' && /^\d[\d,]*%?$/.test(value) ? [name+': '+value] : [];
  });
}

export function readOffer(listing:Trade2Listing, spec:SearchSpec):Offer|undefined {
  const raw=listing.item;
  const price=listing.listing?.price;
  if (!raw || !price || !Number.isFinite(price.amount) || price.amount<=0 || price.amount>spec.max ||
      price.currency!==spec.currency || raw['identified']===false || raw['mirrored'] ||
      (spec.uncorrupted && raw['corrupted']) || !Array.isArray(raw['explicitMods'])) return;
  const name=tradeText(raw['name']);
  if (!name) return;
  const lines=['implicitMods','explicitMods','runeMods','enchantMods','fracturedMods','desecratedMods','craftedMods']
    .flatMap(k=>Array.isArray(raw[k]) ? raw[k].map(tradeText).filter(Boolean) : []);
  const properties=fields(raw['properties']);
  const req=fields(raw['requirements']);
  const chunks=['Item Class: Armour\nRarity: Rare\n'+name+'\n'+(tradeText(raw['baseType'])||'Base')];
  if (properties.length) chunks.push(properties.join('\n'));
  if (req.length) chunks.push('Requirements:\n'+req.join('\n'));
  chunks.push('Item Level: 1',lines.join('\n'));
  const parsed=parseItemText(chunks.join('\n--------\n'));
  if (!parsed || !parsed.explicitMods.length) return;
  const gear=defenceGear(parsed);
  if (gear.level && spec.level && gear.level>spec.level) return;
  return {price:price.amount, name, stats:gear.stats, required:gear.required, lines:gear.lines, review:gear.review};
}
