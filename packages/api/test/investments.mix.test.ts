import { describe, it, expect, afterEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildTestServer } from './helpers';
import { getPortfolioMix } from '../src/lib/portfolioMixService';

let app: FastifyInstance;
afterEach(async () => {
  await app?.close();
});

function seed(app: FastifyInstance, opts: { amfiForHybrid?: string } = {}) {
  const db = app.sqlite;
  const scheme = db.prepare(
    `INSERT INTO investment_schemes (id, scheme_name, amfi_code, amc_name, category, sub_category)
     VALUES (?, ?, ?, 'AMC', ?, ?)`,
  );
  scheme.run(1, 'Alpha Flexi Cap Fund', null, 'equity', 'Flexi Cap');
  scheme.run(2, 'Beta Arbitrage Fund', opts.amfiForHybrid ?? null, 'hybrid', null);
  scheme.run(3, 'Gamma Liquid Fund', null, 'debt', null);
  scheme.run(4, 'Delta Redeemed Fund', null, 'equity', 'Mid Cap');

  const tx = db.prepare(
    `INSERT INTO investment_transactions
      (scheme_id, account_name, investment_app, scheme_name, transaction_type, units, nav, amount, transaction_date)
     VALUES (?, ?, 'CAS', ?, ?, ?, ?, ?, ?)`,
  );
  // scheme 1 held in both accounts
  tx.run(1, 'A', 'Alpha Flexi Cap Fund', 'PURCHASE', 10, 1000, 10000, '2024-01-01');
  tx.run(1, 'B', 'Alpha Flexi Cap Fund', 'PURCHASE', 5, 1200, 6000, '2024-01-01');
  tx.run(2, 'A', 'Beta Arbitrage Fund', 'PURCHASE', 10, 500, 5000, '2024-01-01');
  tx.run(3, 'B', 'Gamma Liquid Fund', 'PURCHASE', 10, 300, 3000, '2024-01-01');
  // fully redeemed
  tx.run(4, 'A', 'Delta Redeemed Fund', 'PURCHASE', 10, 100, 1000, '2024-01-01');
  tx.run(4, 'A', 'Delta Redeemed Fund', 'REDEMPTION', 10, 110, 1100, '2024-06-01');

  // snapshot for scheme 1: 60% Financials, 30% Tech, 10% cash (no sector)
  const sh = db.prepare(
    `INSERT INTO scheme_holdings (scheme_id, as_of_date, security_name, weight_pct, sector)
     VALUES (1, '2026-08-31', ?, ?, ?)`,
  );
  sh.run('Bank X', 60, 'Financials');
  sh.run('Soft Y', 30, 'Technology');

  // accounts + assets
  const acct = db.prepare(
    `INSERT INTO accounts (id, domain, asset_class, institution, label) VALUES (?, 'investment', NULL, ?, ?)`,
  );
  acct.run(1, 'Bank', 'A');
  acct.run(2, 'Bank', 'B');
  const asset = db.prepare(
    `INSERT INTO assets (id, account_id, asset_class, name, valuation_strategy) VALUES (?, ?, ?, ?, 'manual')`,
  );
  asset.run(1, 1, 'ppf', 'PPF of A');
  asset.run(2, 2, 'fd', 'FD of B');
  asset.run(3, 1, 'real_estate', 'Flat');
  const val = db.prepare(
    `INSERT INTO asset_valuations (asset_id, value, valued_at) VALUES (?, ?, '2026-06-30')`,
  );
  val.run(1, 100000);
  val.run(2, 50000);
  val.run(3, 9000000);

  // expense balances
  const t = db.prepare(
    `INSERT INTO transactions
      (transaction_date, description, normalized_description, amount, direction, balance, source_type, dedupe_key, parent_transaction_id)
     VALUES (?, 'x', 'x', 10, 'debit', ?, 'import', ?, ?)`,
  );
  t.run('2026-10-01', 500, 'k1', null);
  t.run('2026-10-22', 678843.54, 'k2', null);
  t.run('2026-10-25', null, 'k3', null); // null balance skipped
  t.run('2026-10-30', 1, 'k4', 2); // child row skipped
}

describe('GET /investments/mix', () => {
  it('sums a scheme held in two accounts under All accounts', async () => {
    app = await buildTestServer();
    seed(app);
    const r = await app.inject({ method: 'GET', url: '/investments/mix' });
    expect(r.statusCode).toBe(200);
    const d = r.json().data;
    for (const k of ['asOf', 'scope', 'totalInr', 'assetClass', 'cash', 'sector', 'equity', 'debt', 'notes']) {
      expect(d).toHaveProperty(k);
    }
    expect(d.scope).toEqual({ account: null });
    const equity = d.assetClass.find((s: any) => s.key === 'equity');
    expect(equity.valueInr).toBeCloseTo(16000, 0); // 10000 + 6000
    // equity tab bucket uses the sum too
    expect(d.equity.totalInr).toBeCloseTo(16000, 0);
    // sector: Financials = 60% of 16000
    const fin = d.sector.buckets.find((b: any) => b.key === 'Financials');
    expect(fin.valueInr).toBeCloseTo(9600, 0);
    // redeemed scheme absent
    const names = JSON.stringify(d);
    expect(names).not.toContain('Delta Redeemed');
    // fixed income: PPF + FD, not real estate
    expect(d.debt.fixedIncome.items.map((i: any) => i.name).sort()).toEqual(['FD of B', 'PPF of A']);
    expect(d.debt.fixedIncome.totalInr).toBeCloseTo(150000, 0);
  });

  it('cash under All equals latest top-level balance with its date', async () => {
    app = await buildTestServer();
    seed(app);
    const d = (await app.inject({ method: 'GET', url: '/investments/mix' })).json().data;
    expect(d.cash.valueInr).toBeCloseTo(678843.54, 2);
    expect(d.cash.asOf).toBe('2026-10-22');
  });

  it('notes name funds valued at cost', async () => {
    app = await buildTestServer();
    seed(app);
    const d = (await app.inject({ method: 'GET', url: '/investments/mix' })).json().data;
    expect(d.notes.join(' ')).toMatch(/Valued at cost.*Alpha Flexi Cap Fund/);
  });

  it('account scoping: only that account holdings, matching fixed assets, no cash', async () => {
    app = await buildTestServer();
    seed(app);
    const d = (await app.inject({ method: 'GET', url: '/investments/mix?account=A' })).json().data;
    expect(d.scope).toEqual({ account: 'A' });
    expect(d.cash).toBeNull();
    const equity = d.assetClass.find((s: any) => s.key === 'equity');
    expect(equity.valueInr).toBeCloseTo(10000, 0);
    expect(d.debt.fixedIncome.items.map((i: any) => i.name)).toEqual(['PPF of A']);
    expect(d.debt.funds.totalInr).toBe(0); // Gamma is in B
  });

  it('unknown chip yields empty mix with 200', async () => {
    app = await buildTestServer();
    seed(app);
    const r = await app.inject({ method: 'GET', url: '/investments/mix?account=Nobody' });
    expect(r.statusCode).toBe(200);
    const d = r.json().data;
    expect(d.assetClass).toEqual([]);
    expect(d.totalInr).toBe(0);
    expect(d.cash).toBeNull();
  });

  it('chip matching several accounts (same label, different institutions) includes all their fixed assets', async () => {
    app = await buildTestServer();
    const db = app.sqlite;
    const acct = db.prepare(
      `INSERT INTO accounts (id, domain, asset_class, institution, label) VALUES (?, 'investment', NULL, ?, 'Vee')`,
    );
    acct.run(1, 'Groww');
    acct.run(2, 'SBI');
    const asset = db.prepare(
      `INSERT INTO assets (id, account_id, asset_class, name, valuation_strategy) VALUES (?, ?, ?, ?, 'manual')`,
    );
    asset.run(1, 1, 'fd', 'FD at Groww');
    asset.run(2, 2, 'ppf', 'PPF at SBI');
    const val = db.prepare(`INSERT INTO asset_valuations (asset_id, value, valued_at) VALUES (?, ?, '2026-06-30')`);
    val.run(1, 40000);
    val.run(2, 70000);
    const d = (await app.inject({ method: 'GET', url: '/investments/mix?account=Vee' })).json().data;
    expect(d.debt.fixedIncome.items.map((i: any) => i.name).sort()).toEqual(['FD at Groww', 'PPF at SBI']);
    expect(d.debt.fixedIncome.totalInr).toBeCloseTo(110000, 0);
  });

  it('empty portfolio returns a well-formed empty mix', async () => {
    app = await buildTestServer();
    const r = await app.inject({ method: 'GET', url: '/investments/mix' });
    expect(r.statusCode).toBe(200);
    const d = r.json().data;
    expect(d.totalInr).toBe(0);
    expect(d.cash).toBeNull();
    expect(d.assetClass).toEqual([]);
  });

  it('service: scheme with an AMFI code is not listed as valued at cost', async () => {
    app = await buildTestServer();
    seed(app, { amfiForHybrid: '555' });
    const nav = {
      getLatestNAV: async () => 600,
      getNAVForDate: async () => 600,
    };
    const mix = await getPortfolioMix(app.repos, undefined, nav as any);
    const hybrid = mix.assetClass.find((s) => s.key === 'hybrid')!;
    expect(hybrid.valueInr).toBeCloseTo(6000, 0); // 10 units * 600
    const note = mix.notes.find((n) => n.startsWith('Valued at cost')) ?? '';
    expect(note).not.toContain('Beta Arbitrage');
    expect(note).toContain('Alpha Flexi Cap Fund');
  });
});
