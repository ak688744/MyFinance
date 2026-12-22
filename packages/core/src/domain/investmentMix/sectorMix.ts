import type { MixHolding, PortfolioMix, SectorBucket } from './types';

export const SECTOR_TOP_N = 8;
const OTHER = 'Other';

export function buildSectorMix(holdings: MixHolding[]): PortfolioMix['sector'] {
  const equity = holdings.filter((h) => h.category === 'equity');
  const equityInr = equity.reduce((s, h) => s + h.valueInr, 0);

  const uncovered: PortfolioMix['sector']['uncovered'] = [];
  const named = new Map<string, number>();
  let other = 0;
  let coveredInr = 0;

  for (const h of equity) {
    if (!h.snapshot || h.snapshot.length === 0) {
      uncovered.push({ schemeId: h.schemeId, name: h.schemeName, valueInr: h.valueInr });
      continue;
    }
    coveredInr += h.valueInr;
    let sumWeights = 0;
    for (const row of h.snapshot) {
      sumWeights += row.weightPct;
      const v = (h.valueInr * row.weightPct) / 100;
      const sector = row.sector;
      if (sector == null || sector === '' || sector === 'Unspecified' || sector === OTHER) {
        other += v;
      } else {
        named.set(sector, (named.get(sector) ?? 0) + v);
      }
    }
    if (sumWeights < 100) other += (h.valueInr * (100 - sumWeights)) / 100;
  }

  const sorted = [...named.entries()].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, SECTOR_TOP_N);
  for (const [, v] of sorted.slice(SECTOR_TOP_N)) other += v;

  const pct = (v: number) => (coveredInr > 0 ? (v / coveredInr) * 100 : 0);
  const buckets: SectorBucket[] = top.map(([key, valueInr]) => ({ key, valueInr, pct: pct(valueInr) }));
  if (other > 0) {
    buckets.push({ key: OTHER, valueInr: other, pct: pct(other) });
  }

  return {
    equityInr,
    coveredInr,
    coveragePct: equityInr > 0 ? (coveredInr / equityInr) * 100 : 0,
    uncovered,
    buckets,
  };
}
