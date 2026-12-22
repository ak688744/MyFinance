import { describe, it, expect } from 'vitest';
import { buildEquityBreakdown, buildDebtBreakdown } from '../../src/domain/investmentMix/typeBreakdown';
import type { MixHolding, MixFixedAsset } from '../../src/domain/investmentMix/types';

let id = 0;
function h(name: string, value: number, category: MixHolding['category'], sub: string | null = null): MixHolding {
  return { schemeId: ++id, schemeName: name, category, subCategory: sub, valueInr: value, valuedAtCost: false, snapshot: null };
}

const equity: MixHolding[] = [
  h('Alpha ELSS Tax Saver Fund Direct Growth', 600000, 'equity', 'ELSS'),
  h('Beta ELSS Fund Direct Growth', 500000, 'equity', 'ELSS'),
  h('Gamma ELSS Fund Direct Growth', 313273, 'equity', 'ELSS'),
  h('Delta Small Cap Fund Direct Growth', 1368350, 'equity', 'Small Cap'),
  h('Epsilon Large Cap Fund Direct Growth', 653815, 'equity', 'Large Cap'),
  h('Zeta Nifty 50 Index Fund Direct Growth', 559457, 'equity', 'Large Cap'),
  h('Eta Midcap Fund Direct Growth', 120144, 'equity', 'Mid Cap'),
  h('Theta Flexi Cap Fund Direct Growth', 73079, 'equity', 'Flexi Cap'),
  h('Iota Arbitrage Fund Direct Growth', 900000, 'hybrid'),
  h('Kappa Short Term Fund Direct Growth', 215129, 'debt', null),
];

describe('buildEquityBreakdown', () => {
  it('groups equity funds by type, sorted desc, ignoring hybrid/debt', () => {
    const r = buildEquityBreakdown(equity);
    expect(Math.abs(r.totalInr - 4188118)).toBeLessThanOrEqual(1);
    expect(r.buckets.map((b) => b.label)).toEqual(['ELSS', 'Small cap', 'Large cap', 'Index', 'Mid cap', 'Flexi cap']);
    expect(r.buckets[0].pct).toBeCloseTo(33.7, 1);
    expect(r.buckets[1].pct).toBeCloseTo(32.7, 1);
    expect(r.buckets[0].funds.map((f) => f.valueInr)).toEqual([600000, 500000, 313273]);
  });
  it('empty input', () => {
    expect(buildEquityBreakdown([])).toEqual({ totalInr: 0, buckets: [] });
  });
});

describe('buildDebtBreakdown', () => {
  const fixed: MixFixedAsset[] = [
    { assetId: 1, assetClass: 'fd', name: 'FD', valueInr: 500000, valuationStrategy: 'computed' },
    { assetId: 2, assetClass: 'ppf', name: 'PPF', valueInr: 1473886, valuationStrategy: 'computed' },
  ];
  it('buckets debt funds and sorts fixed income desc', () => {
    const r = buildDebtBreakdown(equity, fixed);
    expect(r.funds.totalInr).toBe(215129);
    expect(r.funds.buckets).toHaveLength(1);
    expect(r.funds.buckets[0].label).toBe('Short duration');
    expect(r.funds.buckets[0].pct).toBe(100);
    expect(r.fixedIncome.totalInr).toBe(1973886);
    expect(r.fixedIncome.items.map((i) => i.assetClass)).toEqual(['ppf', 'fd']);
  });
  it('empty input', () => {
    expect(buildDebtBreakdown([], [])).toEqual({
      funds: { totalInr: 0, buckets: [] },
      fixedIncome: { totalInr: 0, items: [] },
    });
  });
});
