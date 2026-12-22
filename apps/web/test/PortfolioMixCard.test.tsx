import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { PortfolioMixCard } from '../src/features/investments/PortfolioMixCard';
import { MIX_TAB_STORAGE_KEY } from '../src/features/investments/mixView';
import type { PortfolioMix } from '@myfinance/core';

// jsdom lacks ResizeObserver, which Recharts' ResponsiveContainer needs.
(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const fund = (id: number, name: string, valueInr: number) => ({ schemeId: id, name, valueInr });

function makeMix(over: Partial<PortfolioMix> = {}): PortfolioMix {
  return {
    asOf: '2026-12-17',
    totalInr: 1000000,
    assetClass: [
      { key: 'equity', label: 'Equity', valueInr: 500000, pct: 50 },
      { key: 'hybrid', label: 'Hybrid and arbitrage', valueInr: 168000, pct: 16.8, funds: [fund(7, 'Test Arbitrage Fund', 168000)] },
      { key: 'debt', label: 'Debt funds', valueInr: 150000, pct: 15 },
      { key: 'fixed_income', label: 'Fixed income', valueInr: 100000, pct: 10 },
      { key: 'cash', label: 'Cash', valueInr: 82000, pct: 8.2 },
    ],
    cash: { valueInr: 82000, asOf: '2026-10-01', staleDays: 77 },
    sector: {
      equityInr: 500000, coveredInr: 400000, coveragePct: 80,
      uncovered: [fund(3, 'Test Uncovered Elss', 100000)],
      buckets: [{ key: 'Financial Services', valueInr: 200000, pct: 50 }, { key: 'Technology', valueInr: 200000, pct: 50 }],
    },
    equity: {
      totalInr: 500000,
      buckets: [
        { key: 'elss', label: 'ELSS', valueInr: 300000, pct: 60, funds: [fund(3, 'Test Uncovered Elss', 300000)] },
        { key: 'index', label: 'Index', valueInr: 200000, pct: 40, funds: [fund(4, 'Test Index Fund', 200000)] },
      ],
    },
    debt: {
      funds: { totalInr: 150000, buckets: [{ key: 'liquid', label: 'Overnight and liquid', valueInr: 150000, pct: 100, funds: [fund(5, 'Test Liquid Fund', 150000)] }] },
      fixedIncome: { totalInr: 100000, items: [{ assetId: 1, assetClass: 'ppf', name: 'My PPF', valueInr: 100000, valuationStrategy: 'computed' }] },
    },
    notes: ['Statement balance is 77 days old. Import a newer statement.'],
    ...over,
  };
}

beforeEach(() => { cleanup(); localStorage.clear(); });

describe('PortfolioMixCard', () => {
  it('renders four tabs and the asset class legend with whole percents summing to 100', () => {
    const { container } = render(<PortfolioMixCard mix={makeMix()} scopeLabel="All accounts" />);
    for (const t of ['Asset class', 'Sector', 'Equity', 'Debt and fixed income']) {
      expect(screen.getByRole('tab', { name: t })).toBeTruthy();
    }
    expect(screen.getByText('Hybrid and arbitrage')).toBeTruthy();
    expect(screen.getByText('Debt funds')).toBeTruthy();
    expect(screen.getByText('Fixed income')).toBeTruthy();
    expect(screen.getByText('Cash')).toBeTruthy();
    const pcts = Array.from(container.querySelectorAll('[data-testid="legend-pct"]')).map((e) => Number(e.textContent!.replace('%', '')));
    expect(pcts).toEqual([50, 17, 15, 10, 8]);
    expect(pcts.reduce((a, b) => a + b, 0)).toBe(100);
    expect(screen.getByText('All accounts')).toBeTruthy();
  });

  it('shows cash as-of date, stale warning note, and hides Unclassified when absent', () => {
    render(<PortfolioMixCard mix={makeMix()} scopeLabel="All accounts" />);
    expect(screen.getByText(/as of/i)).toBeTruthy();
    expect(screen.getByTestId('cash-stale').textContent).toMatch(/77 days old/);
    expect(screen.queryByText('Unclassified')).toBeNull();
  });

  it('shows Unclassified only when present', () => {
    const mix = makeMix();
    mix.assetClass = [...mix.assetClass, { key: 'unclassified', label: 'Unclassified', valueInr: 1000, pct: 0.1, funds: [fund(9, 'Mystery Fund', 1000)] }];
    render(<PortfolioMixCard mix={mix} scopeLabel="x" />);
    expect(screen.getByText('Unclassified')).toBeTruthy();
  });

  it('expands the hybrid row to list its funds', () => {
    render(<PortfolioMixCard mix={makeMix()} scopeLabel="x" />);
    expect(screen.queryByText('Test Arbitrage Fund')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Hybrid and arbitrage/ }));
    expect(screen.getByText('Test Arbitrage Fund')).toBeTruthy();
  });

  it('Sector tab shows coverage and the uncovered-fund warning', () => {
    render(<PortfolioMixCard mix={makeMix()} scopeLabel="x" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Sector' }));
    expect(screen.getByText(/equity covered by holdings data/i)).toBeTruthy();
    expect(screen.getByText(/Test Uncovered Elss/)).toBeTruthy();
    expect(screen.getByText('Financial Services')).toBeTruthy();
  });

  it('Equity tab shows ELSS bar, ELSS note, and expands to funds', () => {
    render(<PortfolioMixCard mix={makeMix()} scopeLabel="x" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Equity' }));
    expect(screen.getByText(/tax wrapper/i)).toBeTruthy();
    expect(screen.queryByText('Test Uncovered Elss')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /ELSS/ }));
    expect(screen.getByText('Test Uncovered Elss')).toBeTruthy();
  });

  it('Debt tab shows both groups, fixed income badge, no Add link when items exist', () => {
    render(<PortfolioMixCard mix={makeMix()} scopeLabel="x" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Debt and fixed income' }));
    expect(screen.getByText('Overnight and liquid')).toBeTruthy();
    expect(screen.getByText('My PPF')).toBeTruthy();
    expect(screen.getByText('computed')).toBeTruthy();
    expect(screen.queryByText(/Add one/)).toBeNull();
  });

  it('Debt tab shows Add one link when no fixed income and calls onAddInvestment', () => {
    const mix = makeMix();
    mix.debt.fixedIncome = { totalInr: 0, items: [] };
    const onAdd = vi.fn();
    render(<PortfolioMixCard mix={mix} scopeLabel="x" onAddInvestment={onAdd} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Debt and fixed income' }));
    fireEvent.click(screen.getByText(/Add one/));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('renders the empty state when total is 0', () => {
    const mix = makeMix({ totalInr: 0, assetClass: [], cash: null, notes: [] });
    render(<PortfolioMixCard mix={mix} scopeLabel="x" />);
    expect(screen.getByText('No investments to show yet.')).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('persists the chosen tab across remounts', () => {
    const { unmount } = render(<PortfolioMixCard mix={makeMix()} scopeLabel="x" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Equity' }));
    expect(localStorage.getItem(MIX_TAB_STORAGE_KEY)).toBe('equity');
    unmount();
    render(<PortfolioMixCard mix={makeMix()} scopeLabel="x" />);
    expect(screen.getByRole('tab', { name: 'Equity' }).getAttribute('aria-selected')).toBe('true');
  });

  it('hides the inline stale-cash warning when there is no days-old note', () => {
    render(<PortfolioMixCard mix={makeMix({ notes: [] })} scopeLabel="x" />);
    expect(screen.getByText(/as of/i)).toBeTruthy();
    expect(screen.queryByTestId('cash-stale')).toBeNull();
  });

  it('Debt tab shows each group total in its header', () => {
    render(<PortfolioMixCard mix={makeMix()} scopeLabel="x" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Debt and fixed income' }));
    expect(screen.getByTestId('debt-funds-total').textContent).toBe('₹1.5L');
    expect(screen.getByTestId('fixed-income-total').textContent).toBe('₹1L');
  });

  it('Sector labels use largest-remainder rounding and sum to 100', () => {
    const mix = makeMix();
    mix.sector.buckets = ['A', 'B', 'C'].map((k) => ({ key: k, valueInr: 100000, pct: 100 / 3 }));
    const { container } = render(<PortfolioMixCard mix={mix} scopeLabel="x" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Sector' }));
    const labels = Array.from(container.querySelectorAll('span.tabular-nums')).map((e) => e.textContent!.match(/(\d+)%/)?.[1]).filter(Boolean).map(Number);
    expect(labels).toEqual([34, 33, 33]);
  });
});
