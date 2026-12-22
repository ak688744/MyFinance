import { useState } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';
import type { PortfolioMix, MixFundRef, TypeBucket } from '@myfinance/core';
import { Card, Badge } from '../../components/ui/primitives';
import { formatCompactINR, formatDate } from '../../lib/format';
import { MIX_TABS, MIX_COLORS, roundPercents, loadMixTab, saveMixTab, type MixTab } from './mixView';

const TAB_LABELS: Record<MixTab, string> = {
  assetClass: 'Asset class',
  sector: 'Sector',
  equity: 'Equity',
  debt: 'Debt and fixed income',
};

type Props = {
  mix: PortfolioMix;
  scopeLabel: string;
  onAddInvestment?: () => void;
};

function FundList({ funds }: { funds: MixFundRef[] }) {
  return (
    <ul className="mt-1 mb-2 ml-4 space-y-0.5">
      {funds.map((f) => (
        <li key={f.schemeId} className="flex justify-between gap-3 text-xs text-ink-muted">
          <span className="truncate">{f.name}</span>
          <span className="tabular-nums shrink-0">{formatCompactINR(f.valueInr)}</span>
        </li>
      ))}
    </ul>
  );
}

function Bar({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="h-2 rounded bg-slate-100 overflow-hidden">
      <div className="h-full rounded" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} />
    </div>
  );
}

/** One expandable bar row, used by the Equity and Debt tabs. */
function TypeRow({ b, pct, color }: { b: TypeBucket; pct: number; color: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="w-full text-left cursor-pointer">
        <div className="flex justify-between text-sm">
          <span>{b.label}</span>
          <span className="tabular-nums text-ink-muted">{formatCompactINR(b.valueInr)} · {pct}%</span>
        </div>
        <Bar pct={b.pct} color={color} />
      </button>
      {open && <FundList funds={b.funds} />}
    </div>
  );
}

function AssetClassView({ mix }: { mix: PortfolioMix }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const pcts = roundPercents(mix.assetClass.map((s) => s.valueInr));
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={mix.assetClass} dataKey="valueInr" nameKey="label" innerRadius={50} outerRadius={80} paddingAngle={2}>
              {mix.assetClass.map((s) => <Cell key={s.key} fill={MIX_COLORS[s.key] ?? '#b3b3b3'} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div>
        <p className="text-xs text-ink-subtle mb-2">Share of total investments</p>
        <ul className="space-y-1">
          {mix.assetClass.map((s, i) => {
            const expandable = !!s.funds && s.funds.length > 0;
            const row = (
              <>
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ background: MIX_COLORS[s.key] ?? '#b3b3b3' }} aria-hidden />
                  <span>{s.label}</span>
                </span>
                <span className="tabular-nums text-ink-muted">
                  {formatCompactINR(s.valueInr)} · <span data-testid="legend-pct">{pcts[i]}%</span>
                </span>
              </>
            );
            return (
              <li key={s.key}>
                {expandable ? (
                  <button
                    type="button"
                    aria-expanded={openKey === s.key}
                    onClick={() => setOpenKey(openKey === s.key ? null : s.key)}
                    className="w-full flex justify-between text-sm cursor-pointer"
                  >
                    {row}
                  </button>
                ) : (
                  <div className="flex justify-between text-sm">{row}</div>
                )}
                {expandable && openKey === s.key && <FundList funds={s.funds!} />}
                {s.key === 'cash' && mix.cash && (
                  <p className="text-xs text-ink-subtle ml-4">
                    as of {formatDate(mix.cash.asOf)}
                    {mix.notes.some((n) => /days old/.test(n)) && (
                      <span data-testid="cash-stale" className="text-amber-600"> · {mix.cash.staleDays} days old</span>
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function SectorView({ mix }: { mix: PortfolioMix }) {
  const s = mix.sector;
  if (s.equityInr <= 0) return <p className="text-sm text-ink-subtle">No equity funds held.</p>;
  const sectorPcts = roundPercents(s.buckets.map((b) => b.valueInr));
  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-subtle">
        {formatCompactINR(s.coveredInr)} of {formatCompactINR(s.equityInr)} equity covered by holdings data ({Math.round(s.coveragePct)}%). Percent shown is of that part. Arbitrage funds are excluded.
      </p>
      {s.buckets.length === 0 ? (
        <p className="text-sm text-ink-subtle">No sector data available.</p>
      ) : (
        s.buckets.map((b, i) => (
          <div key={b.key}>
            <div className="flex justify-between text-sm">
              <span>{b.key}</span>
              <span className="tabular-nums text-ink-muted">{formatCompactINR(b.valueInr)} · {sectorPcts[i]}%</span>
            </div>
            <Bar pct={b.pct} color={MIX_COLORS.equity!} />
          </div>
        ))
      )}
      {s.uncovered.length > 0 && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded p-2">
          No holdings data for: {s.uncovered.map((f) => `${f.name} (${formatCompactINR(f.valueInr)})`).join(', ')}
        </p>
      )}
    </div>
  );
}

function EquityView({ mix }: { mix: PortfolioMix }) {
  const e = mix.equity;
  if (e.buckets.length === 0) return <p className="text-sm text-ink-subtle">No equity funds held.</p>;
  const pcts = roundPercents(e.buckets.map((b) => b.valueInr));
  return (
    <div className="space-y-2">
      <p className="text-xs text-ink-subtle">Share of equity funds by fund type.</p>
      {e.buckets.map((b, i) => <TypeRow key={b.key} b={b} pct={pcts[i]!} color={MIX_COLORS.equity!} />)}
      <p className="text-xs text-ink-subtle">ELSS is a tax wrapper rather than a style, so it can hold funds of different caps.</p>
    </div>
  );
}

function DebtView({ mix, onAddInvestment }: { mix: PortfolioMix; onAddInvestment?: () => void }) {
  const { funds, fixedIncome } = mix.debt;
  const fundPcts = roundPercents(funds.buckets.map((b) => b.valueInr));
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h4 className="flex justify-between text-xs font-semibold uppercase text-ink-subtle">
          <span>Debt funds</span>
          <span data-testid="debt-funds-total" className="tabular-nums">{formatCompactINR(funds.totalInr)}</span>
        </h4>
        {funds.buckets.length === 0 ? (
          <p className="text-sm text-ink-subtle">No debt funds held.</p>
        ) : (
          <>
            <p className="text-xs text-ink-subtle">Share of debt funds by type.</p>
            {funds.buckets.map((b, i) => <TypeRow key={b.key} b={b} pct={fundPcts[i]!} color={MIX_COLORS.debt!} />)}
          </>
        )}
      </section>
      <section className="space-y-2">
        <h4 className="flex justify-between text-xs font-semibold uppercase text-ink-subtle">
          <span>Fixed income</span>
          <span data-testid="fixed-income-total" className="tabular-nums">{formatCompactINR(fixedIncome.totalInr)}</span>
        </h4>
        {fixedIncome.items.length === 0 ? (
          <p className="text-sm text-ink-subtle">
            <span>None held yet. </span>
            {onAddInvestment && (
              <button type="button" onClick={onAddInvestment} className="underline cursor-pointer">Add one</button>
            )}
          </p>
        ) : (
          <ul className="space-y-1">
            {fixedIncome.items.map((a) => (
              <li key={a.assetId} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  <span>{a.name}</span>
                  <Badge strategy={a.valuationStrategy} />
                </span>
                <span className="tabular-nums text-ink-muted">{formatCompactINR(a.valueInr)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function PortfolioMixCard({ mix, scopeLabel, onAddInvestment }: Props) {
  const [tab, setTab] = useState<MixTab>(() => loadMixTab());
  const choose = (t: MixTab) => { setTab(t); saveMixTab(t); };

  return (
    <Card>
      <div className="flex items-baseline justify-between mb-3">
        <h3 className="text-base font-semibold">Portfolio mix</h3>
        <span className="text-xs text-ink-subtle">{scopeLabel}</span>
      </div>
      {mix.totalInr === 0 ? (
        <p className="text-sm text-ink-subtle py-8 text-center">No investments to show yet.</p>
      ) : (
        <>
          <div role="tablist" className="flex gap-1 mb-4 border-b border-border">
            {MIX_TABS.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => choose(t)}
                className={`px-3 py-1.5 text-sm cursor-pointer -mb-px border-b-2 ${tab === t ? 'border-brand text-brand font-medium' : 'border-transparent text-ink-muted'}`}
              >
                {TAB_LABELS[t]}
              </button>
            ))}
          </div>
          {tab === 'assetClass' && <AssetClassView mix={mix} />}
          {tab === 'sector' && <SectorView mix={mix} />}
          {tab === 'equity' && <EquityView mix={mix} />}
          {tab === 'debt' && <DebtView mix={mix} onAddInvestment={onAddInvestment} />}
          {mix.notes.length > 0 && (
            <ul className="mt-4 space-y-0.5 text-xs text-ink-subtle">
              {mix.notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}
