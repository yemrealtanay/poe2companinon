/** Each independent trial starts from the same state; cost includes restoring it. */
export function scenario(budget: number, cost: number, chance?: number) {
  if (![budget, cost].every(n => Number.isFinite(n) && n > 0)) return;
  const ratio = budget / cost;
  const attempts = Math.floor(ratio + Number.EPSILON * ratio);
  if (!Number.isSafeInteger(attempts) || attempts > 1e9) return;
  const total = attempts * cost;
  const base = { attempts, total, left: Math.max(0, budget - total) };
  if (chance === undefined) return base;
  if (!Number.isFinite(chance) || chance <= 0 || chance > 100) return;
  const p = chance / 100;
  const probability = attempts === 0 ? 0 : p === 1 ? 1 : -Math.expm1(attempts * Math.log1p(-p));
  return { ...base, probability, expected: cost / p, capped: cost * probability / p };
}
