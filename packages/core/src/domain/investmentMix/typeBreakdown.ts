import { debtFundType, equityFundType, type FundType } from './fundType';
import type { MixFixedAsset, MixFundRef, MixHolding, TypeBucket } from './types';

function bucketize(
  holdings: MixHolding[],
  typeOf: (h: MixHolding) => FundType,
): { totalInr: number; buckets: TypeBucket[] } {
  const totalInr = holdings.reduce((s, h) => s + h.valueInr, 0);
  const map = new Map<string, { label: string; funds: MixFundRef[] }>();
  for (const h of holdings) {
    const t = typeOf(h);
    const entry = map.get(t.key) ?? { label: t.label, funds: [] };
    entry.funds.push({ schemeId: h.schemeId, name: h.schemeName, valueInr: h.valueInr });
    map.set(t.key, entry);
  }
  const buckets: TypeBucket[] = [...map.entries()].map(([key, e]) => {
    const funds = e.funds.sort((a, b) => b.valueInr - a.valueInr);
    const valueInr = funds.reduce((s, f) => s + f.valueInr, 0);
    return { key, label: e.label, valueInr, pct: totalInr > 0 ? (valueInr / totalInr) * 100 : 0, funds };
  });
  buckets.sort((a, b) => b.valueInr - a.valueInr);
  return { totalInr, buckets };
}

export function buildEquityBreakdown(holdings: MixHolding[]): { totalInr: number; buckets: TypeBucket[] } {
  return bucketize(
    holdings.filter((h) => h.category === 'equity'),
    (h) => equityFundType(h.schemeName, h.subCategory),
  );
}

export function buildDebtBreakdown(
  holdings: MixHolding[],
  fixedAssets: MixFixedAsset[],
): {
  funds: { totalInr: number; buckets: TypeBucket[] };
  fixedIncome: { totalInr: number; items: MixFixedAsset[] };
} {
  const funds = bucketize(
    holdings.filter((h) => h.category === 'debt'),
    (h) => debtFundType(h.schemeName),
  );
  const items = [...fixedAssets].sort((a, b) => b.valueInr - a.valueInr);
  return { funds, fixedIncome: { totalInr: items.reduce((s, i) => s + i.valueInr, 0), items } };
}
