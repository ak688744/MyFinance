import {
  computePortfolioMix,
  getAllAssets,
  getHoldings,
  getLatestNAV,
  getNAVForDate,
  type NavLookup,
  type PortfolioMix,
  type MixHolding,
  type MixFixedAsset,
  type MixCashInput,
} from '@myfinance/core';
import type { Repos } from '../plugins/db';

const nav: NavLookup = {
  getNAVForDate: (amfiCode, date) => getNAVForDate(amfiCode, date),
  getLatestNAV: (amfiCode) => getLatestNAV(amfiCode),
};

const FIXED_CLASSES = new Set(['fd', 'ppf', 'epf', 'nps']);

export type PortfolioMixResponse = PortfolioMix & { scope: { account: string | null } };

function localDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export async function getPortfolioMix(
  repos: Repos,
  account?: string,
  navLookup: NavLookup = nav,
  today: Date = new Date(),
): Promise<PortfolioMixResponse> {
  const portfolioDeps = {
    txRepo: repos.txRepo,
    holdingsRepo: repos.holdingsRepo,
    nav: navLookup,
  };

  // (1) Mutual-fund holdings: sum value per scheme across accounts/apps.
  const rows = await getHoldings(portfolioDeps, account ? { account } : {}, today);
  const bySchemeValue = new Map<number, { row: (typeof rows)[number]; value: number }>();
  for (const h of rows) {
    if (h.schemeId === null || !(h.currentValue > 0)) continue;
    const e = bySchemeValue.get(h.schemeId);
    if (e) e.value += h.currentValue;
    else bySchemeValue.set(h.schemeId, { row: h, value: h.currentValue });
  }
  const holdings: MixHolding[] = [];
  for (const [schemeId, { row, value }] of bySchemeValue) {
    const scheme = repos.schemeRepo.getSchemeById(schemeId);
    const snap = repos.schemeHoldingsRepo.getLatestSnapshot(schemeId);
    holdings.push({
      schemeId,
      schemeName: row.schemeName,
      category: row.category,
      subCategory: row.subCategory,
      valueInr: value,
      valuedAtCost: !scheme?.amfiCode,
      snapshot: snap.length === 0 ? null : snap.map((s) => ({ sector: s.sector, weightPct: s.weightPct })),
    });
  }

  // (2) Fixed-income assets, scoped by matching the chip name to account label.
  let accountIds: (number | undefined)[] = [undefined];
  if (account) {
    accountIds = repos.accountRepo
      .list({ domain: 'investment' })
      .filter((a) => a.label === account)
      .map((a) => a.id);
  }
  const fixedAssets: MixFixedAsset[] = [];
  for (const accountId of accountIds) {
    const all = await getAllAssets(
      {
        assetRepo: repos.assetRepo,
        contributionRepo: repos.assetContributionRepo,
        rateRepo: repos.assetRateRepo,
        valuationRepo: repos.assetValuationRepo,
        liabilityRepo: repos.liabilityRepo,
        getMfHoldings: async () => [], // MF handled above; avoid a second NAV pass
      },
      accountId !== undefined ? { account: accountId } : {},
      today,
    );
    for (const a of all) {
      if (a.assetId === null || !FIXED_CLASSES.has(a.assetClass)) continue;
      fixedAssets.push({
        assetId: a.assetId,
        assetClass: a.assetClass as MixFixedAsset['assetClass'],
        name: a.name,
        valueInr: a.currentValue,
        valuationStrategy: a.valuationStrategy,
      });
    }
  }

  // (3) Cash: latest bank balances, All accounts only.
  let cash: MixCashInput = null;
  if (!account) {
    const balances = repos.expenseTxRepo.latestBalances();
    if (balances.length > 0) {
      cash = {
        valueInr: balances.reduce((s, b) => s + b.balance, 0),
        asOf: balances.map((b) => b.asOf).sort().at(-1) as string,
      };
    }
  }

  const mix = computePortfolioMix({ holdings, fixedAssets, cash, today: localDate(today) });
  return { ...mix, scope: { account: account ?? null } };
}
