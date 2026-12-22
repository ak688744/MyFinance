import { inferSubCategory } from '../investmentAnalysis/subCategory';
import type { MixBucketKey, MixFundRef, MixHolding, MixSlice, PortfolioMix, PortfolioMixInput } from './types';

const LABELS: Record<MixBucketKey, string> = {
  equity: 'Equity',
  hybrid: 'Hybrid and arbitrage',
  debt: 'Debt funds',
  fixed_income: 'Fixed income',
  cash: 'Cash',
  unclassified: 'Unclassified',
};

const ORDER: MixBucketKey[] = ['equity', 'hybrid', 'debt', 'fixed_income', 'cash', 'unclassified'];

const MS_PER_DAY = 86_400_000;

function bucketOf(h: MixHolding): MixBucketKey {
  if (h.category === 'equity' || h.category === 'hybrid' || h.category === 'debt') return h.category;
  return 'unclassified';
}

function toRef(h: MixHolding): MixFundRef {
  const ref: MixFundRef = { schemeId: h.schemeId, name: h.schemeName, valueInr: h.valueInr };
  const label = inferSubCategory(h.schemeName)?.label;
  if (label) ref.typeLabel = label;
  return ref;
}

function wholeDays(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / MS_PER_DAY);
}

export function buildAssetClassMix(input: PortfolioMixInput): {
  totalInr: number;
  slices: MixSlice[];
  cash: PortfolioMix['cash'];
} {
  const values: Record<MixBucketKey, number> = {
    equity: 0,
    hybrid: 0,
    debt: 0,
    fixed_income: 0,
    cash: 0,
    unclassified: 0,
  };
  const funds: Record<'hybrid' | 'unclassified', MixFundRef[]> = { hybrid: [], unclassified: [] };

  for (const h of input.holdings) {
    const key = bucketOf(h);
    values[key] += h.valueInr;
    if (key === 'hybrid' || key === 'unclassified') funds[key].push(toRef(h));
  }
  for (const a of input.fixedAssets) values.fixed_income += a.valueInr;
  if (input.cash) values.cash += input.cash.valueInr;

  const totalInr = ORDER.reduce((s, k) => s + values[k], 0);

  const slices: MixSlice[] = [];
  for (const key of ORDER) {
    if (!(values[key] > 0)) continue;
    const slice: MixSlice = {
      key,
      label: LABELS[key],
      valueInr: values[key],
      pct: totalInr > 0 ? (values[key] / totalInr) * 100 : 0,
    };
    if (key === 'hybrid' || key === 'unclassified') {
      slice.funds = [...funds[key]].sort((a, b) => b.valueInr - a.valueInr);
    }
    slices.push(slice);
  }

  const cash = input.cash
    ? {
        valueInr: input.cash.valueInr,
        asOf: input.cash.asOf,
        staleDays: wholeDays(input.cash.asOf, input.today),
      }
    : null;

  return { totalInr, slices, cash };
}
