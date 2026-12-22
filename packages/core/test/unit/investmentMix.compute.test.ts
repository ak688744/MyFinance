import { describe, it, expect } from 'vitest';
import { computePortfolioMix } from '../../src/domain/investmentMix/computePortfolioMix';
import { buildAssetClassMix } from '../../src/domain/investmentMix/assetClassMix';
import type { MixHolding, PortfolioMixInput } from '../../src/domain/investmentMix/types';

let id = 0;
function h(
  name: string,
  value: number,
  category: MixHolding['category'],
  sub: string | null = null,
  extra: Partial<MixHolding> = {},
): MixHolding {
  return { schemeId: ++id, schemeName: name, category, subCategory: sub, valueInr: value, valuedAtCost: false, snapshot: null, ...extra };
}
const snap = [
  { sector: 'Financials', weightPct: 60 },
  { sector: 'IT', weightPct: 40 },
];

function build(): PortfolioMixInput {
  return {
    today: '2026-12-17',
    holdings: [
      h('Alpha Small Cap Fund Direct Growth', 1000000, 'equity', 'Small Cap', { snapshot: snap }),
      h('Beta Large Cap Fund Direct Growth', 500000, 'equity', 'Large Cap', { snapshot: snap }),
      h('Gamma Flexi Cap Fund Direct Growth', 250000, 'equity', 'Flexi Cap'), // no snapshot
      h('Iota Arbitrage Fund Direct Growth', 400000, 'hybrid'),
      h('Kappa Short Term Fund Direct Growth', 200000, 'debt', null, { valuedAtCost: true }),
    ],
    fixedAssets: [{ assetId: 1, assetClass: 'ppf', name: 'PPF', valueInr: 300000, valuationStrategy: 'computed' }],
    cash: { valueInr: 100000, asOf: '2026-10-22' },
  };
}

function allNumbersFinite(v: unknown): boolean {
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(allNumbersFinite);
  if (v && typeof v === 'object') return Object.values(v).every(allNumbersFinite);
  return true;
}

describe('computePortfolioMix', () => {
  it('composes the three builders consistently', () => {
    const input = build();
    const mix = computePortfolioMix(input);
    const ac = buildAssetClassMix(input);
    expect(mix.asOf).toBe('2026-12-17');
    expect(mix.totalInr).toBe(2750000);
    expect(mix.totalInr).toBe(ac.totalInr);
    expect(mix.assetClass).toEqual(ac.slices);
    expect(mix.cash).toEqual({ valueInr: 100000, asOf: '2026-10-22', staleDays: 56 });
    const equitySlice = mix.assetClass.find((s) => s.key === 'equity')!;
    expect(mix.equity.totalInr).toBe(1750000);
    expect(mix.equity.totalInr).toBe(equitySlice.valueInr);
    expect(mix.sector.equityInr).toBe(1750000);
    expect(mix.sector.coveredInr).toBe(1500000); // Gamma uncovered
    expect(mix.sector.uncovered.map((u) => u.name)).toEqual(['Gamma Flexi Cap Fund Direct Growth']);
    expect(mix.debt.funds.totalInr).toBe(200000);
    expect(mix.debt.fixedIncome.totalInr).toBe(300000);
  });

  it('emits notes in order, each only when applicable', () => {
    const mix = computePortfolioMix(build());
    expect(mix.notes).toHaveLength(4);
    expect(mix.notes[0]).toMatch(/hybrid/i);
    expect(mix.notes[1]).toMatch(/valued at cost/i);
    expect(mix.notes[1]).toContain('Kappa Short Term Fund Direct Growth');
    expect(mix.notes[2]).toBe('Statement balance is 56 days old. Import a newer statement.');
    expect(mix.notes[3]).toMatch(/Gamma Flexi Cap Fund Direct Growth/);
  });

  it('omits notes that do not apply', () => {
    const input = build();
    input.holdings = input.holdings.filter((x) => x.category === 'equity' && x.snapshot);
    input.cash = { valueInr: 100000, asOf: '2026-12-01' }; // 16 days
    expect(computePortfolioMix(input).notes).toEqual([]);
    input.cash = { valueInr: 100000, asOf: '2026-11-12' }; // exactly 35 days: not stale
    expect(computePortfolioMix(input).notes).toEqual([]);
    input.cash = { valueInr: 100000, asOf: '2026-11-11' }; // 36 days
    expect(computePortfolioMix(input).notes).toEqual(['Statement balance is 36 days old. Import a newer statement.']);
  });

  it('empty input is structurally complete with no NaN', () => {
    const mix = computePortfolioMix({ holdings: [], fixedAssets: [], cash: null, today: '2026-12-17' });
    expect(mix.totalInr).toBe(0);
    expect(mix.assetClass).toEqual([]);
    expect(mix.cash).toBeNull();
    expect(mix.notes).toEqual([]);
    expect(mix.equity).toEqual({ totalInr: 0, buckets: [] });
    expect(mix.debt.funds).toEqual({ totalInr: 0, buckets: [] });
    expect(mix.debt.fixedIncome).toEqual({ totalInr: 0, items: [] });
    expect(mix.sector.buckets).toEqual([]);
    expect(mix.sector.uncovered).toEqual([]);
    expect(allNumbersFinite(mix)).toBe(true);
    expect(JSON.stringify(mix)).not.toMatch(/NaN|Infinity/);
  });
});
