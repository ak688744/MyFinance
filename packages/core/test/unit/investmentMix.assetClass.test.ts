import { describe, expect, it } from 'vitest';
import { buildAssetClassMix } from '../../src/domain/investmentMix/assetClassMix';
import type { MixHolding, PortfolioMixInput } from '../../src/domain/investmentMix/types';

const h = (
  schemeId: number,
  schemeName: string,
  category: MixHolding['category'],
  valueInr: number,
): MixHolding => ({
  schemeId,
  schemeName,
  category,
  subCategory: null,
  valueInr,
  valuedAtCost: false,
  snapshot: null,
});

const input: PortfolioMixInput = {
  holdings: [
    h(1, 'Alpha Flexi Cap Fund', 'equity', 3000000),
    h(2, 'Beta Mid Cap Fund', 'equity', 1188119),
    h(3, 'Gamma Arbitrage Fund', 'hybrid', 400000),
    h(4, 'Delta Arbitrage Fund', 'hybrid', 300000),
    h(5, 'Epsilon Arbitrage Fund', 'hybrid', 192282),
    h(6, 'Zeta Short Term Debt Fund', 'debt', 215129),
  ],
  fixedAssets: [
    { assetId: 1, assetClass: 'ppf', name: 'PPF', valueInr: 1473886, valuationStrategy: 'computed' },
  ],
  cash: { valueInr: 678843.54, asOf: '2026-10-22' },
  today: '2026-12-17',
};

describe('buildAssetClassMix', () => {
  it('builds ordered slices with correct totals and percentages', () => {
    const r = buildAssetClassMix(input);
    expect(r.totalInr).toBeCloseTo(7448259.54, 2);
    expect(r.slices.map((s) => s.key)).toEqual(['equity', 'hybrid', 'debt', 'fixed_income', 'cash']);
    expect(r.slices.map((s) => s.label)).toEqual([
      'Equity',
      'Hybrid and arbitrage',
      'Debt funds',
      'Fixed income',
      'Cash',
    ]);
    const pct = Object.fromEntries(r.slices.map((s) => [s.key, s.pct]));
    expect(pct.equity).toBeCloseTo(56.2, 1);
    expect(pct.hybrid).toBeCloseTo(12.0, 1);
    expect(pct.debt).toBeCloseTo(2.9, 1);
    expect(pct.fixed_income).toBeCloseTo(19.8, 1);
    expect(pct.cash).toBeCloseTo(9.1, 1);
    expect(r.slices.reduce((a, s) => a + s.pct, 0)).toBeCloseTo(100, 9);
  });

  it('lists hybrid funds sorted by value with type labels', () => {
    const hybrid = buildAssetClassMix(input).slices.find((s) => s.key === 'hybrid')!;
    expect(hybrid.funds!.map((f) => f.schemeId)).toEqual([3, 4, 5]);
    expect(hybrid.funds![0].typeLabel).toBe('arbitrage');
    expect(hybrid.funds![0].valueInr).toBe(400000);
  });

  it('reports cash staleness in whole days', () => {
    expect(buildAssetClassMix(input).cash).toEqual({
      valueInr: 678843.54,
      asOf: '2026-10-22',
      staleDays: 56,
    });
  });

  it('handles empty input without NaN', () => {
    const r = buildAssetClassMix({ holdings: [], fixedAssets: [], cash: null, today: '2026-12-17' });
    expect(r.totalInr).toBe(0);
    expect(r.slices).toEqual([]);
    expect(r.cash).toBeNull();
  });

  it('puts null/other category holdings in unclassified with funds listed', () => {
    const r = buildAssetClassMix({
      holdings: [h(9, 'Mystery Fund', null, 500), h(10, 'Other Fund', 'other', 200)],
      fixedAssets: [],
      cash: null,
      today: '2026-12-17',
    });
    expect(r.slices).toHaveLength(1);
    expect(r.slices[0].key).toBe('unclassified');
    expect(r.slices[0].valueInr).toBe(700);
    expect(r.slices[0].funds!.map((f) => f.schemeId)).toEqual([9, 10]);
    expect(r.slices[0].pct).toBeCloseTo(100, 9);
  });
});
