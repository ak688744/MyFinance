export const MIX_TABS = ['assetClass', 'sector', 'equity', 'debt'] as const;
export type MixTab = (typeof MIX_TABS)[number];
export const MIX_TAB_STORAGE_KEY = 'myfinance.investments.mixTab.v1';

export const MIX_COLORS: Record<string, string> = {
  equity: '#257de0',
  hybrid: '#6a4ce2',
  debt: '#00b894',
  fixed_income: '#f2a600',
  cash: '#878787',
  unclassified: '#b3b3b3',
};

/** Largest-remainder rounding to whole numbers; sums to exactly 100 when sum(values) > 0. */
export function roundPercents(values: number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (values.length === 0 || !(total > 0)) return values.map(() => 0);
  const scaled = values.map((v) => (Math.max(v, 0) / total) * 100);
  const floors = scaled.map((v) => Math.floor(v));
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = scaled
    .map((v, i) => ({ i, rem: v - floors[i]! }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  const out = [...floors];
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]! += 1;
    left -= 1;
  }
  return out;
}

export function loadMixTab(): MixTab {
  try {
    const v = localStorage.getItem(MIX_TAB_STORAGE_KEY);
    return (MIX_TABS as readonly string[]).includes(v ?? '') ? (v as MixTab) : 'assetClass';
  } catch {
    return 'assetClass';
  }
}

export function saveMixTab(tab: MixTab): void {
  try {
    localStorage.setItem(MIX_TAB_STORAGE_KEY, tab);
  } catch {
    /* ignore */
  }
}
