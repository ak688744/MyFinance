import { describe, it, expect } from 'vitest';
import { buildSectorMix, SECTOR_TOP_N } from '../../src/domain/investmentMix/sectorMix';
import type { MixHolding } from '../../src/domain/investmentMix/types';

let id = 0;
function h(
  name: string,
  value: number,
  category: MixHolding['category'],
  snapshot: MixHolding['snapshot'],
): MixHolding {
  return { schemeId: ++id, schemeName: name, category, subCategory: null, valueInr: value, valuedAtCost: false, snapshot };
}
const get = (r: ReturnType<typeof buildSectorMix>, k: string) => r.buckets.find((b) => b.key === k);

describe('buildSectorMix', () => {
  it('rolls up covered funds, null sector and shortfall into Other', () => {
    const a = h('Fund A', 1_000_000, 'equity', [
      { sector: 'Financial', weightPct: 60 },
      { sector: 'Technology', weightPct: 30 },
      { sector: null, weightPct: 5 },
    ]);
    const r = buildSectorMix([a]);
    expect(SECTOR_TOP_N).toBe(8);
    expect(get(r, 'Financial')!.valueInr).toBeCloseTo(600_000);
    expect(get(r, 'Technology')!.valueInr).toBeCloseTo(300_000);
    expect(get(r, 'Other')!.valueInr).toBeCloseTo(100_000);
    expect(r.coveredInr).toBeCloseTo(1_000_000);
    expect(get(r, 'Financial')!.pct).toBeCloseTo(60);
    expect(get(r, 'Technology')!.pct).toBeCloseTo(30);
    expect(get(r, 'Other')!.pct).toBeCloseTo(10);
    expect(r.buckets[r.buckets.length - 1].key).toBe('Other');
  });

  it('puts funds without snapshot in uncovered and reports coverage', () => {
    const a = h('Fund A', 1_000_000, 'equity', [{ sector: 'Financial', weightPct: 100 }]);
    const b = h('Fund B', 500_000, 'equity', null);
    const c = h('Fund C', 100_000, 'equity', []);
    const r = buildSectorMix([a, b, c]);
    expect(r.uncovered.map((f) => f.schemeId)).toEqual([b.schemeId, c.schemeId]);
    expect(r.uncovered[0]).toMatchObject({ name: 'Fund B', valueInr: 500_000 });
    expect(r.equityInr).toBeCloseTo(1_600_000);
    expect(r.coveredInr).toBeCloseTo(1_000_000);
    expect(r.coveragePct).toBeCloseTo(62.5);
  });

  it('coverage is ~66.7 with one covered and one uncovered', () => {
    const a = h('A', 1_000_000, 'equity', [{ sector: 'Financial', weightPct: 100 }]);
    const b = h('B', 500_000, 'equity', null);
    expect(buildSectorMix([a, b]).coveragePct).toBeCloseTo(66.7, 1);
  });

  it('weights over 100 add no negative Other', () => {
    const a = h('A', 1_000_000, 'equity', [
      { sector: 'Financial', weightPct: 100 },
      { sector: 'Unspecified', weightPct: 4 },
    ]);
    const r = buildSectorMix([a]);
    expect(get(r, 'Financial')!.valueInr).toBeCloseTo(1_000_000);
    expect(get(r, 'Other')!.valueInr).toBeCloseTo(40_000);
    expect(r.buckets.every((b) => b.valueInr >= 0)).toBe(true);
  });

  it('ignores non-equity funds even with a snapshot', () => {
    const arb = h('Arb', 900_000, 'hybrid', [{ sector: 'Financial', weightPct: 100 }]);
    const r = buildSectorMix([arb]);
    expect(r.equityInr).toBe(0);
    expect(r.buckets).toEqual([]);
    expect(r.coveragePct).toBe(0);
  });

  it('keeps top 8 named sectors and folds the rest into Other', () => {
    const snap = Array.from({ length: 10 }, (_, i) => ({ sector: `S${i}`, weightPct: 10 - i * 0.5 }));
    // weights 10,9.5,...,5.5 sum 77.5; shortfall 22.5
    const r = buildSectorMix([h('A', 1_000_000, 'equity', snap)]);
    const named = r.buckets.filter((b) => b.key !== 'Other');
    expect(named).toHaveLength(8);
    expect(named.map((b) => b.key)).toEqual(['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7']);
    expect(r.buckets[r.buckets.length - 1].key).toBe('Other');
    // S8 (6) + S9 (5.5) + shortfall 22.5 = 34% of 1,000,000
    expect(get(r, 'Other')!.valueInr).toBeCloseTo(340_000);
  });

  it('handles no equity', () => {
    const r = buildSectorMix([h('D', 100, 'debt', null)]);
    expect(r).toEqual({ equityInr: 0, coveredInr: 0, coveragePct: 0, uncovered: [], buckets: [] });
  });

  it('uses coveredInr (not equityInr) as the pct denominator', () => {
    const a = h('A', 1_000_000, 'equity', [{ sector: 'Financial', weightPct: 100 }]);
    const b = h('B', 500_000, 'equity', null);
    const r = buildSectorMix([a, b]);
    expect(get(r, 'Financial')!.pct).toBeCloseTo(100);
    expect(r.coveragePct).toBeCloseTo(66.7, 1);
    expect(r.uncovered.map((f) => f.schemeId)).toEqual([b.schemeId]);
  });

  it('sums the same sector across funds weighted by fund value', () => {
    const a = h('A', 1_000_000, 'equity', [{ sector: 'Financial', weightPct: 40 }, { sector: 'Technology', weightPct: 60 }]);
    const b = h('B', 500_000, 'equity', [{ sector: 'Financial', weightPct: 20 }, { sector: 'Technology', weightPct: 80 }]);
    const r = buildSectorMix([a, b]);
    expect(get(r, 'Financial')!.valueInr).toBeCloseTo(500_000);
    expect(get(r, 'Technology')!.valueInr).toBeCloseTo(1_000_000);
    expect(get(r, 'Financial')!.pct).toBeCloseTo(33.33, 1);
  });

  it('merges a source sector literally named Other into Other', () => {
    const a = h('A', 1_000_000, 'equity', [{ sector: 'Financial', weightPct: 70 }, { sector: 'Other', weightPct: 20 }]);
    const r = buildSectorMix([a]);
    expect(r.buckets.filter((b) => b.key === 'Other')).toHaveLength(1);
    expect(get(r, 'Other')!.valueInr).toBeCloseTo(300_000);
  });
});
