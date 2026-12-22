import type { ItemPriceView } from './ipc';

export function priceEvidence(r: Extract<ItemPriceView, { kind: 'trade' }>) {
  const values = r.listings.flatMap(l => l.duplicateSeller || l.divine === undefined ? [] : [l.divine]).sort((a,b) => a-b);
  const notes: string[] = [];
  if (r.total && values.length < 3) notes.push('Üçten az karşılaştırılabilir ilan var.');
  if (r.listings.some(l => l.duplicateSeller)) notes.push('Aynı satıcının yalnızca en ucuz çevrilebilir ilanı sayıldı.');
  if (r.listings.some(l => l.divine === undefined)) notes.push('Kuru bilinmeyen ilanlar hesap dışında.');
  if (r.unmatched.length) notes.push(r.unmatched.length + ' mod aramaya katılmadı.');
  if (values.length >= 3 && values[1]! >= 2 * values[0]!) notes.push('İkinci ilan en ucuzun en az iki katı. İlk fiyatı kontrol et.');
  // Interpolated quartiles of the cheapest offers, not a sale price prediction.
  const quartile = (q: number, sample = values) => {
    const i = (sample.length - 1) * q;
    const lo = Math.floor(i);
    return sample[lo]! + (sample[Math.ceil(i)]! - sample[lo]!) * (i - lo);
  };
  const band = values.length >= 5 ? { low: quartile(0.25), high: quartile(0.75) } : undefined;
  if (band && band.high >= 2 * band.low) notes.push('Fiyatlar çok dağınık. İlanlardaki modları karşılaştır.');
  const near = (r.similarDivines ?? []).filter(v => Number.isFinite(v) && v > 0).sort((a,b) => a-b);
  const stable = near.length >= 5 && quartile(0.75, near) < 2 * quartile(0.25, near);
  const guide = stable && !r.relaxed && !r.unmatched.length ? {
    quick: quartile(0.25, near), typical: quartile(0.5, near), patient: quartile(0.75, near),
  } : undefined;
  return { count: values.length, notes, band, guide, near: near.length };
}
