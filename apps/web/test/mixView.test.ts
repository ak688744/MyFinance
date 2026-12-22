import { describe, it, expect, vi, afterEach } from 'vitest';
import { roundPercents, loadMixTab, saveMixTab, MIX_COLORS, MIX_TABS } from '../src/features/investments/mixView';

function stubStorage(impl: Partial<Storage>) {
  vi.stubGlobal('localStorage', impl);
}
afterEach(() => vi.unstubAllGlobals());

describe('roundPercents', () => {
  it('rounds with largest remainder and sums to 100', () => {
    expect(roundPercents([56.23, 11.98, 2.89, 19.79, 9.11])).toEqual([56, 12, 3, 20, 9]);
  });
  it('sums to 100 on three equal-ish thirds', () => {
    const r = roundPercents([33.4, 33.3, 33.3]);
    expect(r.reduce((a, b) => a + b, 0)).toBe(100);
    expect(r).toEqual([34, 33, 33]);
  });
  it('handles empty and zero inputs', () => {
    expect(roundPercents([])).toEqual([]);
    expect(roundPercents([0, 0])).toEqual([0, 0]);
  });
  it('normalizes when inputs do not sum to 100', () => {
    const r = roundPercents([1, 1, 1]);
    expect(r.reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe('mix tab persistence', () => {
  it('defaults to assetClass when storage is empty', () => {
    stubStorage({ getItem: () => null });
    expect(loadMixTab()).toBe('assetClass');
  });
  it('defaults when storage throws', () => {
    stubStorage({ getItem: () => { throw new Error('nope'); } });
    expect(loadMixTab()).toBe('assetClass');
  });
  it('defaults on an unknown value', () => {
    stubStorage({ getItem: () => 'bogus' });
    expect(loadMixTab()).toBe('assetClass');
  });
  it('round-trips a saved tab', () => {
    const store: Record<string, string> = {};
    stubStorage({ getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } });
    saveMixTab('sector');
    expect(loadMixTab()).toBe('sector');
  });
  it('saveMixTab never throws', () => {
    stubStorage({ setItem: () => { throw new Error('full'); } });
    expect(() => saveMixTab('debt')).not.toThrow();
  });
});

describe('constants', () => {
  it('exposes tabs and colors', () => {
    expect(MIX_TABS).toEqual(['assetClass', 'sector', 'equity', 'debt']);
    expect(MIX_COLORS.equity).toBe('#257de0');
    expect(MIX_COLORS.unclassified).toBe('#b3b3b3');
  });
});
