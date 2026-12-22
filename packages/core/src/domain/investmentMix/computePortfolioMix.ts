import { buildAssetClassMix } from './assetClassMix';
import { buildDebtBreakdown, buildEquityBreakdown } from './typeBreakdown';
import { buildSectorMix } from './sectorMix';
import type { PortfolioMix, PortfolioMixInput } from './types';

const CASH_STALE_DAYS = 35;

export function computePortfolioMix(input: PortfolioMixInput): PortfolioMix {
  const ac = buildAssetClassMix(input);
  const sector = buildSectorMix(input.holdings);
  const equity = buildEquityBreakdown(input.holdings);
  const debt = buildDebtBreakdown(input.holdings, input.fixedAssets);

  const notes: string[] = [];
  if (input.holdings.some((h) => h.category === 'hybrid')) {
    notes.push('Hybrid and arbitrage funds are excluded from the Sector, Equity and Debt views.');
  }
  const atCost = input.holdings.filter((h) => h.valuedAtCost).map((h) => h.schemeName);
  if (atCost.length > 0) notes.push(`Valued at cost: ${atCost.join(', ')}.`);
  if (ac.cash && ac.cash.staleDays > CASH_STALE_DAYS) {
    notes.push(`Statement balance is ${ac.cash.staleDays} days old. Import a newer statement.`);
  }
  if (sector.uncovered.length > 0) {
    notes.push(`No holdings data for: ${sector.uncovered.map((u) => u.name).join(', ')}.`);
  }

  return {
    asOf: input.today,
    totalInr: ac.totalInr,
    assetClass: ac.slices,
    cash: ac.cash,
    sector,
    equity,
    debt,
    notes,
  };
}
