import type { ItemFit } from '../item/fit';
import type { CraftPlan, CraftRoll, CraftStage } from '../../shared/ipc';
import type { ItemMod, ParsedItem } from '../item/types';

export type { CraftPlan, CraftRoll, CraftStage, CraftStep, StepRisk } from '../../shared/ipc';

/**
 * Rule-based craft coach: reads the item state (rarity, open affixes, fractured
 * and corrupted flags, how well the mods rolled) and the build target, and says
 * what the next sensible crafting step is. Nothing is sent to the game: the
 * player does the step and copies the item again; the plan follows the new state.
 *
 * The currency behaviour below is general PoE2 knowledge (mid-2026) and may
 * drift between patches; the overlay says so next to the plan.
 */

const NOT_CRAFTABLE = ['Currency', 'Gem', 'Divination Card'];
const NOT_CRAFTABLE_CLASSES = ['waystones', 'tablets', 'relics', 'omens', 'stackable currency', 'socketable', 'skill gems', 'support gems', 'meta gems', 'uncut', 'pinnacle', 'quest items', 'map fragments'];
const NO_QUALITY_CLASSES = ['amulets', 'rings', 'belts', 'jewels', 'charms', 'flasks'];

function maxAffixes(item: ParsedItem): number {
  if (item.rarity === 'Magic') return 2;
  if ((item.itemClass ?? '').toLowerCase().startsWith('jewel')) return 4;
  return 6;
}

function kindOf(m: ItemMod): 'prefix' | 'suffix' | undefined {
  const k = m.header?.kind.toLowerCase() ?? '';
  if (k.includes('prefix')) return 'prefix';
  if (k.includes('suffix')) return 'suffix';
  return undefined;
}

function countAffixes(item: ParsedItem): CraftPlan['affixes'] {
  const max = maxAffixes(item);
  // The parser shares the same header object across hybrid stat lines.
  const mods = [...new Map(item.explicitMods.map(m => [m.header ?? m, m])).values()];
  const known = mods.length > 0 && mods.every((m) => kindOf(m) !== undefined);
  if (!known) return { known: false, prefixes: 0, suffixes: 0, total: mods.length, max };
  const prefixes = mods.filter((m) => kindOf(m) === 'prefix').length;
  const suffixes = mods.length - prefixes;
  const side = max / 2;
  if (prefixes > side || suffixes > side) return { known: false, prefixes, suffixes, total: mods.length, max };
  return { known: true, prefixes, suffixes, total: mods.length, max, openPrefix: Math.max(0, side - prefixes), openSuffix: Math.max(0, side - suffixes) };
}

/** How high each mod rolled in its range, from an advanced copy. */
export function weakRolls(item: ParsedItem, below = 50): CraftRoll[] {
  const out: CraftRoll[] = [];
  for (const m of item.explicitMods) {
    if (!m.ranges) continue;
    const parts: number[] = [];
    m.values.forEach((v, i) => {
      const r = m.ranges?.[i];
      if (r && r[1] > r[0]) parts.push(((v - r[0]) / (r[1] - r[0])) * 100);
    });
    if (parts.length === 0) continue;
    const percent = Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
    if (percent < below) out.push({ text: m.text, percent });
  }
  return out;
}

function headlineFor(stage: CraftStage, item: ParsedItem, a: CraftPlan['affixes'], w: CraftPlan['wanted']): string {
  const target = w ? ` · hedefin ${w.have.length + w.missing.length} modundan ${w.have.length}’i var` : '';
  const count = a.known ? ` · ${a.total}/${a.max} mod` : '';
  switch (stage) {
    case 'unsupported':
      return 'Bu eşya craft edilen türden değil';
    case 'unidentified':
      return 'Tanımlanmamış eşya';
    case 'corrupted':
      return `Bozulmuş (corrupted) eşya${count}${target}`;
    case 'unique':
      return `Unique${target}`;
    case 'normal':
      return `Normal (beyaz) eşya · ilvl ${item.itemLevel ?? '?'}`;
    case 'magic':
      return `Magic${count}${target}`;
    default:
      return `Rare${count}${target}`;
  }
}

export function craftPlan(item: ParsedItem, fit?: ItemFit): CraftPlan {
  const affixes = countAffixes(item);
  const locked = item.explicitMods.filter((m) => m.flags.some((f) => /fractured/i.test(f))).map((m) => m.text);
  const rolls = weakRolls(item);

  let wanted: CraftPlan['wanted'];
  const best = fit?.best;
  if (best && (best.matches.length > 0 || best.missing.length > 0) && fit.verdict !== 'no-slot' && fit.verdict !== 'no-build') {
    const have = best.matches.map((m) => m.item);
    const haveSet = new Set(have);
    wanted = {
      have,
      missing: best.missing,
      offTarget: item.explicitMods.map((m) => m.text).filter((t) => !haveSet.has(t)),
    };
  }

  const cls = (item.itemClass ?? '').toLowerCase();
  let stage: CraftStage;
  if (NOT_CRAFTABLE.includes(item.rarity ?? '') || NOT_CRAFTABLE_CLASSES.some((c) => cls.includes(c)) || !item.rarity) stage = 'unsupported';
  else if (item.unidentified) stage = 'unidentified';
  else if (item.corrupted || item.mirrored) stage = 'corrupted';
  else if (item.rarity === 'Unique') stage = 'unique';
  else if (item.rarity === 'Normal') stage = 'normal';
  else if (item.rarity === 'Magic') stage = 'magic';
  else stage = 'rare';

  const plan: CraftPlan = { stage, headline: '', affixes, locked, weakRolls: rolls, steps: [], notes: [] };
  if (wanted) plan.wanted = wanted;
  plan.headline = headlineFor(stage, item, affixes, wanted);
  const steps = plan.steps;
  const notes = plan.notes;
  const missingText = wanted && wanted.missing.length > 0 ? wanted.missing.slice(0, 4).join('; ') : '';

  if ((stage === 'magic' || stage === 'rare') && !affixes.known) {
    steps.push({ action: 'Önce Ctrl+Alt+C ile mod gruplarını doğrula', why: 'Tek mod birden fazla satır içerebilir. Açık yer sayısı kesinleşmeden orb harcama.', risk: 'safe' });
    return plan;
  }
  if (stage === 'rare' && wanted) {
    const open = (affixes.openPrefix ?? 0) + (affixes.openSuffix ?? 0);
    if (wanted.missing.length > open) notes.push(`Eksik hedef satırı ${wanted.missing.length}, boş mod yeri ${open}. Hibrit modları ve mod gruplarını kontrol et.`);
    if (open && wanted.missing.length && (!affixes.openPrefix || !affixes.openSuffix))
      notes.push(`Yalnızca ${affixes.openPrefix ? 'ön ek' : 'son ek'} eklenebilir. Hedef modun türünü ve ilvl şartını doğrula.`);
  }
  if (stage === 'unsupported') {
    notes.push('Para birimi, gem, waystone ve benzerleri için craft planı yok.');
  } else if (stage === 'unidentified') {
    steps.push({ action: 'Scroll of Wisdom ile tanımla', why: 'Modları görmeden craft kararı verilemez; tanımlamak ucuzdur.', risk: 'safe' });
  } else if (stage === 'corrupted') {
    notes.push(item.mirrored ? 'Mirrored (aynalanmış) eşya değiştirilemez.' : 'Bozulmuş eşyada orb ile mod eklenemez, çıkarılamaz, değerler yeniden çevrilemez.');
    steps.push({ action: 'Craft etme: olduğu gibi giy, sat ya da bırak', why: 'Tek karar eşyanın şu hali işine yarayıp yaramadığı.', risk: 'safe' });
  } else if (stage === 'unique') {
    steps.push({
      action: rolls.length > 0 ? 'İstersen Divine Orb ile değerleri yeniden çevir' : 'Craft gerekmiyor: unique’in modları sabit',
      why: rolls.length > 0
        ? `Düşük gelen değerler var (${rolls.map((r) => `%${r.percent}`).join(', ')}); Divine rastgeledir, iyileştirdiği kadar kötüleştirebilir. Değerli bir eşyada tek tek ucuz denemeye değmez.`
        : 'Okunabilen aralıklarda düşük değer saptanmadı. Aralıkları Ctrl+Alt+C ile kontrol et.',
      risk: rolls.length > 0 ? 'random' : 'safe',
    });
    notes.push('Vaal Orb ile bozmak (corrupt) geri alınamaz bir kumardır; eşyanın bozulmamış hali değerliyse yapma.');
  } else if (stage === 'normal') {
    if ((item.itemLevel ?? 0) > 0 && (item.itemLevel ?? 0) < 75) {
      notes.push(`Eşya seviyesi ${item.itemLevel}: üst kademe modlar (yaklaşık ilvl 80+) gelmez. Endgame craft için daha yüksek ilvl’li base ara.`);
    }
    if ((item.quality ?? 0) < 20 && !NO_QUALITY_CLASSES.some((c) => cls.includes(c))) {
      steps.push({ action: 'Önce kaliteyi %20’ye çıkar (Armourer’s Scrap / Blacksmith’s Whetstone gibi)', why: 'Normal eşyada ucuz; rare olduktan sonra da yapılır ama bu çoğu zaman en ucuz zamanıdır.', risk: 'safe' });
    }
    steps.push({ action: 'Orb of Transmutation ile magic yap', why: 'İlk mod rastgele gelir.', risk: 'random' });
    steps.push({ action: 'Orb of Augmentation ile ikinci modu ekle', why: 'Magic’te bir ön ek, bir son ek yeri vardır; ikisi de doluysa Regal’e geç.', risk: 'random' });
    steps.push({ action: 'Hedef modlardan en az biri geldiyse Regal Orb ile rare yap', why: 'Regal bir mod daha ekler; geri dönüşü yoktur. Hiç hedef mod yoksa yeni base ile baştan başla.', risk: 'random' });
    steps.push({ action: 'Rare’de boş yerlere Exalted Orb at', why: 'Her Exalted bir rastgele mod ekler; kötü gelirse sonra Annulment/Chaos ile uğraşılır.', risk: 'random' });
    notes.push('İstediğin modlardan birini garanti eden bir Essence’i magic eşyada kullanmak (Essence’in rare yaptığı sürümlerde) Transmutation yolundan daha az şansa bağlıdır.');
  } else if (stage === 'magic') {
    const haveWanted = wanted ? wanted.have.length > 0 : undefined;
    if (haveWanted === false) {
      steps.push({ action: 'Bu base’e daha fazla currency harcama', why: `Hedef modlardan hiçbiri yok${missingText ? ` (aranan: ${missingText})` : ''}; magic’te modları geri almanın ucuz yolu yok, yeni base çoğu zaman daha ucuz.`, risk: 'safe' });
    } else {
      if (affixes.total < 2) {
        steps.push({ action: 'Orb of Augmentation ile boş modu doldur', why: 'Magic eşyada iki mod yeri var; biri boş.', risk: 'random' });
      }
      steps.push({ action: 'Hedef mod(lar) tamamsa Regal Orb ile rare yap', why: 'Regal mevcut modları korur ve bir mod ekler. Geri dönüşü yok.', risk: 'random' });
    }
    notes.push('Magic’te mod yenilemek için Chaos kullanılmaz (yalnızca rare’de çalışır).');
  } else {
    // rare
    const open = affixes.known ? (affixes.openPrefix ?? 0) + (affixes.openSuffix ?? 0) : affixes.max - affixes.total;
    const missing = wanted?.missing ?? [];
    const offTarget = (wanted?.offTarget ?? []).filter(line => !locked.includes(line));
    if (wanted && missing.length === 0) {
      steps.push({ action: 'Hedef modların hepsi var: craft’ı bitir', why: 'Kalan iş ince ayar: giy ya da sat.', risk: 'safe' });
      if (rolls.length > 0) {
        steps.push({
          action: 'İstersen Divine Orb ile düşük değerleri yeniden çevir',
          why: `Yarıdan düşük gelen: ${rolls.map((r) => `${r.text} (%${r.percent})`).join('; ')}. Divine bütün değerleri rastgele yeniden çevirir, düşebilir de; eşya zaten iyiyse riske değmez.`,
          risk: 'random',
        });
      }
    } else if (open > 0) {
      const where = affixes.known ? ` (ön ek ${affixes.openPrefix}, son ek ${affixes.openSuffix} boş)` : '';
      steps.push({
        action: `Exalted Orb ile boş modları doldur${where}`,
        why: `${open} boş mod yeri var${missingText ? `; aradığın: ${missingText}` : ''}. Her denemede yeni mod rastgele gelir; hangi türün geleceğini seçemezsin (Omen/Desecrate gibi yollar varsa onlar yönlendirir).`,
        risk: 'random',
      });
      if (offTarget.length > 0 && missing.length > 0) {
        notes.push(`Hedefte olmayan mod(lar): ${offTarget.slice(0, 3).join('; ')}. Yer açılınca bunlar Annulment/Chaos adayı.`);
      }
    } else if (missing.length > 0 && offTarget.length > 0) {
      steps.push({
        action: 'Orb of Annulment ya da Chaos Orb ile hedefte olmayan modu atmayı dene',
        why: `Eşya dolu ama hedefte olmayan mod(lar) var: ${offTarget.slice(0, 3).join('; ')}. Annulment rastgele bir modu siler (iyi modu da silebilir); Chaos birini silip yenisini ekler. Önce kıymetli modlara dokunmayan bir Omen varsa onu kullan.`,
        risk: 'random',
      });
      steps.push({ action: 'Her denemeden sonra eşyayı tekrar kopyala', why: 'Plan yeni duruma göre yenilenir; iyi mod gittiyse bırakıp baştan başlamak daha ucuz olabilir.', risk: 'safe' });
    } else if (wanted) {
      steps.push({ action: 'Bu eşyayı bırak ya da sat', why: 'Eşya dolu ve hedef modlar eksik; ek currency çoğunlukla zarara gider.', risk: 'safe' });
    } else {
      steps.push({ action: 'Hedef build yok: hangi modlar kıymetli, sen karar ver', why: affixes.known && open > 0 ? 'Boş yer varsa Exalted, dolu ve kötü modlar varsa Annulment/Chaos mantıklı; hedef olmadan hangisinin “kötü” olduğunu bilemem.' : 'Hedef olmadan hangi modun kötü olduğunu bilemem.', risk: 'safe' });
    }
    if (locked.length > 0) {
      notes.push(`Fractured (kilitli) mod: ${locked.join('; ')}. Annulment/Chaos bunu silmez; planına katılır.`);
    }
    steps.push({ action: 'Vaal Orb’u en sona bırak (ya da hiç kullanma)', why: 'Bozmak geri alınamaz; sonrasında hiçbir craft yapılamaz. Yalnızca eşya zaten bitmişse.', risk: 'irreversible' });
  }

  if (stage !== 'unsupported' && stage !== 'corrupted') {
    notes.push('Her adımdan sonra eşyayı tekrar kopyala (oyunda Ctrl+C, sonra eşya kısayolu): plan yeni durumdan yenilenir. Uygulama oyuna hiçbir şey göndermez; currency’yi sen kullanırsın.');
    notes.push('Maliyet piyasa değerini geçmesin: önce eşyanın fiyatına bak. Orb davranışı yama ile değişebilir; emin değilsen orb’un oyundaki açıklamasını oku.');
  }
  return plan;
}
