import type {
  InvestmentTransaction, Scheme, CashFlow, TransactionType, TransactionSummary,
  TransactionWithSchemeMeta,
  Account, AccountDomain, Asset, AssetContribution, AssetRate, AssetValuation,
  Liability, SchemeFundamentals, StoredFundHolding,
  UniverseFund, FundPerformanceRow, CategoryStatRow, NavPoint,
} from '../types';
import type { Tag } from '../domain/tags';

export interface InvestmentTxRepo {
  getTransactions(filters?: {
    account?: string; schemeId?: number; schemeName?: string;
    type?: TransactionType; startDate?: string; endDate?: string; limit?: number;
  }): InvestmentTransaction[];
  getTransactionsByScheme(schemeId: number): InvestmentTransaction[];
  getCashFlows(filters?: {
    account?: string; schemeId?: number; startDate?: string; endDate?: string;
  }): CashFlow[];
  getTransactionSummary(filters?: {
    account?: string; startDate?: string; endDate?: string;
  }): TransactionSummary;
  getEarliestTransactionDate(filters: { account?: string; schemeId?: number }): string | null;
  getUnitsPerSchemeUpTo(endDate: string, filters: { account?: string }): Map<number, number>;
  /**
   * DELETE FROM investment_transactions WHERE account_name = ? AND
   * investment_app = ? AND transaction_date BETWEEN ? AND ?. Returns deleted row
   * count. Used by importInvestmentTransactions for date-range replacement.
   */
  deleteByAccountAppDateRange(account: string, app: string, startDate: string, endDate: string): number;
  /**
   * DELETE FROM investment_transactions WHERE account_name = ? AND
   * transaction_date <= ? across ALL investment_app values. Returns the deleted
   * count plus a per-app breakdown (counted before deleting). Caller supplies
   * the transaction. Used by the CAS import (supersedes earlier apps' rows).
   */
  deleteByAccountUpToDate(account: string, endDate: string): { deleted: number; byApp: Record<string, number> };
  /**
   * Transactions joined with scheme metadata (LEFT JOIN investment_schemes),
   * filtered to rows with a non-null scheme_id, ordered by transaction_date ASC.
   * Optional date window (BETWEEN start AND end, inclusive). This is what the
   * original portfolioService read for holdings/period aggregation.
   */
  getTransactionsWithSchemeMeta(filters: {
    account?: string; startDate?: string; endDate?: string;
  }): TransactionWithSchemeMeta[];
  /** DISTINCT account_name FROM investment_transactions ORDER BY account_name ASC. */
  getAccounts(): string[];
  insert(tx: Omit<InvestmentTransaction, 'id'>): number;
}

export interface SchemeRepo {
  getSchemeById(id: number): Scheme | null;
  getByAmfiCode(amfiCode: string): Scheme | null;
  getSchemes(filters?: { category?: 'equity'|'debt'|'hybrid'|'other'; amc?: string; search?: string }): Scheme[];
  findSchemeByName(schemeName: string): Scheme | null;
  getSchemesWithAmfi(filters: { account?: string }): { schemeId: number; amfiCode: string }[];
  /**
   * Schemes with a NULL amfi_code, ordered by scheme_name ASC. Faithful port of
   * the `SELECT ... WHERE amfi_code IS NULL ORDER BY scheme_name` that the
   * original amfiMatcher.autoMatchAmfiCodes ran directly against the DB.
   */
  getUnmatchedSchemes(): Scheme[];
  updateAmfiCode(schemeId: number, amfiCode: string): void;
  findByIsin(isin: string): Scheme | null;
  setIsin(schemeId: number, isin: string): void;
  /**
   * Insert a scheme with optional isin/amfi_code. Like matchOrCreateScheme, an
   * existing (scheme_name, amc_name) match returns that scheme's id unchanged.
   */
  createScheme(p: { schemeName: string; isin?: string; amfiCode?: string; amcName?: string;
    category?: 'equity'|'debt'|'hybrid'|'other' }): number;
  matchOrCreateScheme(p: { schemeName: string; amcName?: string;
    category?: 'equity'|'debt'|'hybrid'|'other'; subCategory?: string }): number;
}

/** Row from investment_holdings joined with scheme metadata (import snapshot). */
export type ImportedHoldingRow = {
  id: number;
  schemeId: number | null;
  schemeName: string;
  accountName: string;
  investmentApp: string;
  folioNumber: string | null;
  units: number;
  investedValue: number;
  currentValue: number;
  returnsAmount: number;
  returnsXirr: number | null;
  asOfDate: string;
  amcName: string | null;
  category: Scheme['category'];
  subCategory: string | null;
};

export interface HoldingsRepo {
  getHoldingsValue(filters: { account?: string; schemeId?: number }):
    { currentValue: number; investedValue: number };
  /** Latest imported holdings snapshot per row; optional account filter. */
  list(filters?: { account?: string }): ImportedHoldingRow[];
  insert(h: {
    importHistoryId: number; schemeId: number | null; accountName: string;
    investmentApp: string; schemeName: string; folioNumber: string | null;
    units: number; investedValue: number; currentValue: number;
    returnsAmount: number; returnsXirr: number | null; asOfDate: string;
  }): number;
  /**
   * DELETE FROM investment_holdings WHERE account_name = ? AND
   * investment_app = ? AND as_of_date = ?. Returns deleted row count. Used by
   * importHoldings for same-date replacement.
   */
  deleteByAccountAppDate(account: string, app: string, asOfDate: string): number;
  /**
   * DELETE FROM investment_holdings WHERE account_name = ? (every investment_app,
   * every as_of_date). Returns deleted row count. Used by the CAS import, whose
   * transaction history supersedes any holdings snapshot for the account.
   */
  deleteByAccount(account: string): number;
}

export interface CategoryRepo {
  list(): { id: string; name: string; icon: string | null }[];
  upsertStarter(c: { id: string; name: string; icon: string | null }): void;
  create(c: { id: string; name: string; icon?: string | null }): void;
  rename(id: string, name: string): void;
  /**
   * Delete a category. Reassigns any transactions tagged with it to NULL
   * (Uncategorized) and deletes any category_rules targeting it, then removes
   * the category row — all in one transaction. Non-destructive to txn rows.
   */
  delete(id: string): void;
  exists(id: string): boolean;
}

export type CategoryRuleType = 'merchant' | 'upi_note_keyword' | 'keyword';
export interface StoredCategoryRule {
  id: number;
  ruleType: CategoryRuleType;
  patternValue: string;
  categoryId: string;
  priority: number;
}
export interface CategoryRuleRepo {
  getActiveRules(): StoredCategoryRule[];
  createRule(r: { ruleType: CategoryRuleType; patternValue: string; categoryId: string; priority?: number; createdFromTransactionId?: number }): number;
  updateRuleCategory(
    ruleId: number,
    categoryId: string,
    ruleType?: CategoryRuleType,
    priority?: number,
  ): void;
  deleteRule(ruleId: number): void;
}

export type ExpenseTransactionRow = {
  id: number;
  transactionDate: string;
  description: string;
  amount: number;
  direction: 'debit' | 'credit';
  categoryId: string | null;
  categorySource: string | null;
  aiKeyword: string | null;
  note: string | null;
  tags: Tag[];
  accountId: number | null;
  balance: number | null;
  parentTransactionId: number | null;
};

export interface ExpenseTransactionRepo {
  list(filters?: { limit?: number; offset?: number; categoryId?: string }): unknown[];
  getNonManualForRecategorization(): { id: number; description: string; merchantKey: string | null; upiNoteKeyword: string | null }[];
  /**
   * Set category + source, and optionally an AI keyword. aiKeyword defaults to
   * null: any transition out of 'ai_suggested' clears the pending keyword; only
   * the ai-suggest endpoint passes a keyword to persist it across refreshes.
   */
  updateCategory(id: number, categoryId: string | null, categorySource: string | null, aiKeyword?: string | null): void;
  getById(id: number): { id: number; description: string } | null;
  /**
   * Filterable expense-transaction query (richer than list). All filters
   * optional and AND-combined. direction filters on the credit/debit column.
   * search is a case-insensitive LIKE over description.
   */
  query(filters?: {
    from?: string;            // ISO date inclusive
    to?: string;              // ISO date inclusive
    direction?: 'in' | 'out'; // in => credit, out => debit
    search?: string;
    categoryId?: string;
    accountId?: number;
    parentId?: number;
    limit?: number;
    offset?: number;
  }): ExpenseTransactionRow[];

  /**
   * Aggregated expense summary over the same filter window (no pagination).
   * totalSpent = sum(debit) excluding excludeFromSpend categories; totalIncome =
   * sum(credit) excluding excludeFromSpend categories; saved = income - spent.
   * invested = sum(debit) whose category is in investmentCategories.
   * byCategory/byMonth group debit spend by category / YYYY-MM, both with
   * excludeFromSpend categories removed. Pure read aggregation — no
   * financial-logic math. excludeFromSpend defaults to [] (faithful legacy
   * behaviour: every debit counts as spend); investmentCategories defaults to [].
   */
  summary(filters?: {
    from?: string;
    to?: string;
    accountId?: number;
    excludeFromSpend?: string[];
    investmentCategories?: string[];
  }): {
    totalSpent: number;
    totalIncome: number;
    saved: number;
    invested: number;
    byCategory: { categoryId: string | null; amount: number }[];
    byMonth: { month: string; spent: number }[];
  };
  /**
   * INSERT OR IGNORE INTO transactions (...all columns incl. dedupe_key,
   * category_id, category_source). Returns the changed-row count (1 inserted,
   * 0 ignored on dedupe_key conflict). Faithful port of importTransactions'
   * INSERT OR IGNORE.
   */
  insertIgnore(tx: {
    transactionDate: string;
    valueDate: string | null;
    referenceNumber: string | null;
    description: string;
    normalizedDescription: string;
    merchantKey: string | null;
    upiNoteKeyword: string | null;
    amount: number;
    direction: 'debit' | 'credit';
    categoryId: string | null;
    categorySource: string | null;
    balance: number | null;
    sourceType: string;
    importHistoryId: number;
    dedupeKey: string;
    accountId: number | null;
  }): number;
  /** UPDATE transactions SET account_id = ? WHERE id = ?. */
  updateAccount(id: number, accountId: number | null): void;
  /**
   * Uncategorized (category_id IS NULL) transactions within an inclusive
   * transaction_date window, ordered ASC. Feeds the AI-suggest endpoint.
   */
  listUncategorizedInRange(range: { from: string; to: string; limit?: number }): {
    id: number; description: string; amount: number; direction: 'debit' | 'credit';
  }[];
  /** UPDATE amount on a transaction */
  updateAmount(id: number, amount: number): void;
  /** UPDATE note on a transaction */
  updateNote(id: number, note: string | null): void;
  /** DELETE a transaction by id */
  deleteTransaction(id: number): void;
  /** INSERT a manual transaction (no import history, sourceType='manual') */
  insertManual(tx: {
    transactionDate: string;
    description: string;
    amount: number;
    direction: 'debit' | 'credit';
    categoryId?: string | null;
    note?: string | null;
    accountId?: number | null;
  }): number; // returns inserted id
  /**
   * Insert a split child transaction linked to `parentId`. sourceType='cc_statement',
   * self-generated unique dedupeKey. Used by the CC-bill split flow.
   */
  insertChild(parentId: number, tx: {
    transactionDate: string;
    description: string;
    amount: number;
    direction: 'debit' | 'credit';
    categoryId: string | null;
    categorySource: string | null;
    accountId: number | null;
  }): number;
  /** All child transactions of a split parent, ordered by transaction_date. */
  listChildren(parentId: number): ExpenseTransactionRow[];
  /**
   * Opening/closing statement balance over a date window, from the imported running
   * `balance` column. Only top-level rows with a non-null balance count. opening is
   * the balance before the first row; closing is the last row's balance. null if none.
   */
  balanceRange(filters: { from?: string; to?: string }): { opening: number; closing: number } | null;
  /**
   * Latest imported running balance per account_id (NULL is its own group): the last
   * top-level row (parent_transaction_id IS NULL) with a non-null balance, ordered by
   * (transaction_date, id). Groups with no balance rows are omitted.
   */
  latestBalances(): { accountId: number | null; balance: number; asOf: string }[];
  /** Full row by id (same shape as query rows). */
  getFullById(id: number): ExpenseTransactionRow | null;
  /** Parse the JSON tags column for one transaction. [] when null. */
  getTags(id: number): Tag[];
  /** Replace all tags on a transaction (normalized; empty → NULL). */
  setTags(id: number, tags: Tag[]): void;
  /** Merge tags into a transaction's existing set (incoming source wins on collision). */
  addTags(id: number, tags: Tag[]): void;
  /** Remove one tag (case-insensitive) from a transaction. */
  removeTag(id: number, tag: string): void;
}

export type ImportRecord = {
  kind: 'expense' | 'investment';
  id: number;
  /** expense: source_name; investment: file_name (may be null). */
  sourceName: string | null;
  /** investment only: 'holdings' | 'transactions'; null for expense. */
  importType: 'holdings' | 'transactions' | null;
  /** expense: transaction_count; investment: record_count (may be null). */
  recordCount: number | null;
  /** investment only; null for expense. */
  accountName: string | null;
  investmentApp: string | null;
  /** ISO timestamp (imported_at). */
  importedAt: string;
};

export interface ImportHistoryRepo {
  create(r: { sourceName: string; sourceType: string; transactionCount: number }): number;
  createInvestmentImport(r: {
    accountName: string; investmentApp: string; importType: 'holdings'|'transactions';
    fileName?: string; startDate: string; endDate: string; recordCount?: number;
    totalInvested?: number; totalCurrentValue?: number; totalXirr?: number;
    holderName?: string; holderPan?: string;
  }): number;
  /**
   * SELECT id FROM investment_import_history WHERE account_name = ? AND
   * investment_app = ? AND import_type = ? AND start_date = ? AND end_date = ?.
   * Used by importHoldings to find prior same-date import rows for replacement.
   */
  findInvestmentImports(filters: {
    account: string; app: string; importType: 'holdings'|'transactions';
    startDate: string; endDate: string;
  }): { id: number }[];
  /** DELETE FROM investment_import_history WHERE id = ?. */
  deleteInvestmentImport(id: number): void;
  /**
   * Unified, date-descending list of all import runs across both expense
   * (import_history) and investment (investment_import_history) tables.
   * Non-financial read used by the API's GET /imports.
   */
  listAll(): ImportRecord[];
  /**
   * holder_pan of the newest (highest id) investment_import_history row for the
   * account with investment_app = 'CAS' and import_type = 'transactions' whose
   * holder_pan is not null; else null.
   */
  latestCasPanHash(account: string): string | null;
  /**
   * Account names whose latest CAS transactions-import holder_pan (non-null)
   * equals the given keyed hash. CAS imports only.
   */
  accountsWithPanHash(hash: string): string[];
}

// ── L1.5 unified investment model repos ────────────────────────

export interface AccountRepo {
  list(filters?: { domain?: AccountDomain }): Account[];
  getById(id: number): Account | null;
  create(a: { domain: AccountDomain; assetClass?: string | null; institution: string; label: string }): number;
  findByTriple(domain: AccountDomain, institution: string, label: string): Account | null;
  /** Find-or-create by (domain, institution, label); returns the account id. */
  ensureAccount(a: { domain: AccountDomain; assetClass?: string | null; institution: string; label: string }): number;
}

export interface AssetRepo {
  list(filters?: { account?: number; assetClass?: string; status?: 'active' | 'closed' }): Asset[];
  getById(id: number): Asset | null;
  create(a: {
    accountId: number; assetClass: Asset['assetClass']; name: string;
    valuationStrategy: 'computed' | 'manual'; ingestionMode?: Asset['ingestionMode'];
    params?: Asset['params']; status?: 'active' | 'closed'; openedAt?: string | null;
  }): number;
  update(id: number, patch: Partial<{
    name: string; status: 'active' | 'closed'; params: Asset['params']; openedAt: string | null;
  }>): void;
  delete(id: number): void;
}

export interface AssetContributionRepo {
  listByAsset(assetId: number): AssetContribution[];
  insert(c: { assetId: number; contributionDate: string; amount: number; note?: string | null }): number;
}

export interface AssetRateRepo {
  listByAsset(assetId: number): AssetRate[];
  insert(r: { assetId: number; effectiveFrom: string; rate: number }): number;
}

export interface AssetValuationRepo {
  listByAsset(assetId: number): AssetValuation[];
  insert(v: { assetId: number; value: number; valuedAt: string; note?: string | null }): number;
}

export interface LiabilityRepo {
  list(filters?: { status?: 'active' | 'closed' }): Liability[];
  getById(id: number): Liability | null;
  create(l: {
    accountId?: number | null; name: string; loanType: Liability['loanType'];
    principal: number; annualRate: number; outstandingBalance?: number | null;
    tenureMonths?: number | null;
    emiAmount?: number | null; startDate: string; status?: 'active' | 'closed';
  }): number;
  update(id: number, patch: Partial<{
    name: string; loanType: Liability['loanType']; principal: number; annualRate: number;
    outstandingBalance: number | null; tenureMonths: number | null; emiAmount: number | null;
    startDate: string; status: 'active' | 'closed';
  }>): void;
  delete(id: number): void;
}

// ── AI settings & usage repo interfaces ─────────────────────

export type AiDialect = 'gemini' | 'openai-compatible' | 'bedrock';

export interface AiProviderRow {
  id: string; dialect: AiDialect; label: string;
  secretEnc: string | null; configJson: string | null; createdAt: string;
}
export interface AiModelRow {
  id: string; providerId: string; modelString: string; label: string;
  inputPerM: number; outputPerM: number; createdAt: string;
}
export interface AiTaskRouteRow { task: string; modelId: string; updatedAt: string; }
export interface AiUsageEventRow {
  id: number; ts: string; task: string; providerId: string; dialect: string;
  model: string; inputTokens: number; outputTokens: number; callCount: number;
  costUsd: number | null; ok: number;
}

export interface AiProviderRepo {
  list(): AiProviderRow[];
  get(id: string): AiProviderRow | null;
  create(p: { id: string; dialect: AiDialect; label: string; secretEnc: string | null; configJson: string | null }): void;
  update(id: string, patch: { label?: string; secretEnc?: string | null; configJson?: string | null }): void;
  delete(id: string): void;
  countModels(providerId: string): number;
}
export interface AiModelRepo {
  list(filters?: { providerId?: string }): AiModelRow[];
  get(id: string): AiModelRow | null;
  create(m: { id: string; providerId: string; modelString: string; label: string; inputPerM: number; outputPerM: number }): void;
  update(id: string, patch: { label?: string; inputPerM?: number; outputPerM?: number }): void;
  delete(id: string): void;
  countRoutes(modelId: string): number;
}
export interface AiTaskRouteRepo {
  list(): AiTaskRouteRow[];
  getByTask(task: string): AiTaskRouteRow | null;
  upsert(task: string, modelId: string, updatedAt: string): void;
  delete(task: string): void;
}
export interface AiUsageRepo {
  insert(e: Omit<AiUsageEventRow, 'id'>): number;
  listEvents(filters: { from?: string; to?: string; task?: string; limit: number; offset: number }): AiUsageEventRow[];
  summary(filters: { from?: string; to?: string }): {
    totalCostUsd: number; totalInput: number; totalOutput: number; callCount: number; unpricedCount: number;
    byTask: { task: string; costUsd: number; inputTokens: number; outputTokens: number; calls: number }[];
    byModel: { model: string; costUsd: number; inputTokens: number; outputTokens: number; calls: number }[];
    byDay: { day: string; costUsd: number; byModel: Record<string, number> }[];
    models: string[];
  };
}

export interface ExpenseInsightTriageRow {
  signature: string;
  month: string;
  verdictJson: string;
  triagedAt: string;
}

export interface ExpenseInsightTriageRepo {
  /** Cached triage verdicts for the given signatures (whichever exist). */
  getMany(signatures: string[]): ExpenseInsightTriageRow[];
  /** Insert-or-replace a verdict keyed by signature. */
  upsert(row: { signature: string; month: string; verdictJson: string; triagedAt?: string }): void;
}

export interface SchemeFundamentalsRepo {
  upsert(row: Omit<SchemeFundamentals, 'fetchedAt'> & { fetchedAt?: string }): void;
  get(schemeId: number): SchemeFundamentals | null;
}

export interface SchemeHoldingsRepo {
  replaceSnapshot(schemeId: number, asOfDate: string, rows: Array<Omit<StoredFundHolding, 'id' | 'schemeId' | 'asOfDate'>>): void;
  getLatestSnapshot(schemeId: number): StoredFundHolding[];
  listAsOfDates(schemeId: number): string[];
  prune(schemeId: number, keep: number): number;
}

// ── Performance universe repo ──────────────────────────

export type UniverseSnapshot = {
  builtAt: string;
  asOf: string;
  funds: UniverseFund[];
  monthlyNav: { amfiCode: string; monthEnd: string; nav: number }[];
  performance: FundPerformanceRow[];
  categoryStats: CategoryStatRow[];
};
export type UniverseMeta = { builtAt: string; asOf: string | null };
export type PerformanceWithName = FundPerformanceRow & { schemeName: string; rankable: boolean };
export interface PerformanceUniverseRepo {
  /** Delete every universe row and insert the snapshot. Callers wrap this in runInTransaction. */
  replaceAll(snapshot: UniverseSnapshot): void;
  getMeta(): UniverseMeta | null;
  getFund(amfiCode: string): UniverseFund | null;
  listFunds(filter?: { category?: string; rankableOnly?: boolean }): UniverseFund[];
  /** Month-end NAV points, ascending. */
  getMonthlyNav(amfiCode: string): NavPoint[];
  getPerformance(amfiCodes: string[]): FundPerformanceRow[];
  listPerformanceByCategory(category: string): PerformanceWithName[];
  getCategoryStats(category: string): CategoryStatRow[];
  listAllCategoryStats(): CategoryStatRow[];
  listCategories(): string[];
}

// ── Investment review caching and candidate details ──────────────────────

export type InvestmentReviewCacheRow = { signature: string; reviewJson: string; model: string | null; createdAt: string };
export interface InvestmentReviewCacheRepo {
  get(signature: string): InvestmentReviewCacheRow | null;
  put(row: { signature: string; reviewJson: string; model?: string | null }): void;
}

export type CandidateDetailsRow = { amfiCode: string; detailsJson: string; fetchedAt: string };
export interface CandidateDetailsRepo {
  get(amfiCode: string): CandidateDetailsRow | null;
  upsert(row: { amfiCode: string; detailsJson: string }): void;
  /** Delete rows fetched before `isoDate` (YYYY-MM-DD). Returns the number deleted. */
  pruneOlderThan(isoDate: string): number;
}
