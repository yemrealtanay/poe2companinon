import { gearCategory } from '../../shared/categories';
import { currencies, editorRows, validBounds, type CustomTrade, type Bounds } from '../../shared/tradeEditor';
import type { ParsedItem } from '../item/types';
import type { TradeQueryPlan } from './itemPrice';
import { normalizeStatText, type Trade2StatEntry, type Trade2StatFilter } from './trade2';

function limits(b: Bounds): Bounds {
  return { ...(b.min !== undefined && {min:b.min}), ...(b.max !== undefined && {max:b.max}) };
}
export function customPlan(item: ParsedItem, index: Map<string,Trade2StatEntry[]>, edit: CustomTrade): TradeQueryPlan|string {
  const rows = editorRows(item);
  if (!item.base || !rows.length || !Array.isArray(edit.rows) || edit.rows.length !== rows.length ||
      !currencies.includes(edit.currency) || !validBounds(edit.price) || (edit.price.min ?? 0)<0 || (edit.price.max ?? 0)<0)
    return 'Eşya tabanını ve fiyat aralığını kontrol et.';
  const filters: Trade2StatFilter[] = [];
  const category = item.rarity==='Unique' || edit.exactBase===true ? undefined : gearCategory(item.itemClass,item.base);
  const instant = edit.instantOnly===true;
  const searched = [category ?? (item.name && item.rarity === 'Unique' ? item.name : item.base),
    instant?'Instant Buyout':'Instant Buyout and In Person',
    item.corrupted ? 'Corrupted' : 'Bozulmamış'];
  const describe = (label:string,b:Bounds) => searched.push(label +
    (b.min === undefined ? '' : ' ≥ '+b.min) + (b.max === undefined ? '' : ' ≤ '+b.max));
  for (const [i,row] of rows.entries()) {
    const pick = edit.rows[i];
    if (!pick || typeof pick.enabled !== 'boolean') return 'Geçersiz mod seçimi.';
    if (!pick.enabled) continue;
    if (!validBounds(pick)) return 'Geçersiz aralık: '+row.label;
    const m = row.mod;
    let id = 'pseudo.pseudo_total_life';
    if (m) {
      const type = m.flags.find(f => ['fractured','crafted','desecrated'].includes(f)) ??
        (m.source === 'secondary' ? 'explicit' : m.source);
      const entry = index.get(normalizeStatText(m.text))?.find(e => e.type === type && !e.option);
      if (!entry) return 'Trade eşleştiremedi. Bu modu kaldır: '+row.label;
      id = entry.id;
    }
    if (filters.some(f=>f.id===id)) return 'Yinelenen filtrelerden birini kaldır: '+row.label;
    const value = row.numeric ? limits(pick) : {};
    filters.push({id,...(Object.keys(value).length && {value})});
    describe(row.label,value);
  }
  const min = edit.countMin;
  if (min !== undefined) {
    if (!Number.isInteger(min) || min < 1 || min > filters.length) return 'Geçersiz Count değeri.';
    searched.push('Count ≥ '+min+' / '+filters.length);
  }
  const price = { ...limits(edit.price), ...(edit.currency && {option:edit.currency}) };
  if (Object.keys(price).length) describe(edit.currency || 'Fiyat',edit.price);
  return {statFilterCount:filters.length, searched, unmatched:[], query:{
    query:{status:{option:instant?'securable':'available'},...(!category && {type:item.base}),...(item.rarity==='Unique' && item.name && {name:item.name}),
      stats:[min === undefined ? {type:'and',filters} : {type:'count',filters,value:{min}}], filters:{
        ...(category && {type_filters:{filters:{category:{option:category},rarity:{option:item.rarity==='Magic'?'magic':'rare'}}}}),
        misc_filters:{filters:{corrupted:{option:String(item.corrupted)}}},
        ...(Object.keys(price).length && {trade_filters:{filters:{price}}})
      }},sort:{price:'asc'}
  }};
}
