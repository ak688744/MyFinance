import { describe, it, expect } from 'vitest';
import { runMigrations } from '../../src/db/migrate';
import { makeExpenseTransactionRepo } from '../../src/repositories/expenseTransactionRepo';

function setup() {
  const { db, sqlite } = runMigrations(':memory:');
  const repo = makeExpenseTransactionRepo(db);
  let n = 0;
  const addAccount = (label: string) =>
    Number(sqlite.prepare(`INSERT INTO accounts (domain, institution, label) VALUES ('expense', 'Bank', ?)`).run(label).lastInsertRowid);
  const add = (
    date: string,
    balance: number | null,
    opts: { parent?: number | null; accountId?: number | null } = {},
  ) => {
    n += 1;
    const r = sqlite.prepare(
      `INSERT INTO transactions (transaction_date, description, normalized_description, amount, direction,
         source_type, dedupe_key, balance, parent_transaction_id, account_id)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).run(date, `T${n}`, `t${n}`, 10, 'debit', 'hdfc', `k${n}`, balance, opts.parent ?? null, opts.accountId ?? null);
    return Number(r.lastInsertRowid);
  };
  return { repo, add, addAccount };
}

describe('expenseTxRepo.latestBalances', () => {
  it('returns [] for an empty table', () => {
    expect(setup().repo.latestBalances()).toEqual([]);
  });

  it('returns the balance of the latest-dated row', () => {
    const { repo, add } = setup();
    add('2026-06-02', 1400);
    add('2026-06-01', 900);
    expect(repo.latestBalances()).toEqual([{ accountId: null, balance: 1400, asOf: '2026-06-02' }]);
  });

  it('breaks same-date ties by higher id', () => {
    const { repo, add } = setup();
    add('2026-06-01', 500);
    add('2026-06-01', 700);
    expect(repo.latestBalances()).toEqual([{ accountId: null, balance: 700, asOf: '2026-06-01' }]);
  });

  it('ignores child rows and null balances', () => {
    const { repo, add } = setup();
    const parent = add('2026-06-01', 900);
    add('2026-06-05', 123, { parent });
    add('2026-06-06', null);
    expect(repo.latestBalances()).toEqual([{ accountId: null, balance: 900, asOf: '2026-06-01' }]);
  });

  it('returns one entry per account_id', () => {
    const { repo, add, addAccount } = setup();
    const a = addAccount('A');
    const b = addAccount('B');
    add('2026-06-01', 100, { accountId: a });
    add('2026-06-03', 300, { accountId: a });
    add('2026-06-02', 200, { accountId: b });
    add('2026-06-04', 50);
    const res = repo.latestBalances();
    expect(res).toHaveLength(3);
    expect(res).toContainEqual({ accountId: a, balance: 300, asOf: '2026-06-03' });
    expect(res).toContainEqual({ accountId: b, balance: 200, asOf: '2026-06-02' });
    expect(res).toContainEqual({ accountId: null, balance: 50, asOf: '2026-06-04' });
  });

  it('omits groups whose rows all have null balance', () => {
    const { repo, add, addAccount } = setup();
    const a = addAccount('A');
    add('2026-06-01', null, { accountId: a });
    expect(repo.latestBalances()).toEqual([]);
  });
});
