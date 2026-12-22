export type {
  NetWorthSummary, NetWorthPoint, PortfolioSummary, PeriodReturns,
  Holding, AssetAllocation, ValuedAsset, Liability, AmortizationRow, LoanStatus,
  Account, AssetClass, ValuationStrategy, Period,
  PortfolioMix, MixBucketKey, MixSlice, MixFundRef, TypeBucket, SectorBucket,
} from '@myfinance/core';
import type { PortfolioMix } from '@myfinance/core';

/** API response for GET /investments/mix: the core mix plus the applied scope. */
export type PortfolioMixResponse = PortfolioMix & { scope: { account: string | null } };

export type ExpenseRow = {
  id: number; transactionDate: string; description: string;
  amount: number; direction: 'debit' | 'credit';
  categoryId: string | null; categorySource: string | null; aiKeyword: string | null;
  note: string | null; accountId: number | null; balance: number | null;
  tags: { tag: string; source: 'user' | 'agent' }[];
  parentTransactionId: number | null;
};

export type SplitChild = ExpenseRow;
export type SplitResult = {
  parentId: number;
  parentAmount: number;
  detectedTotal: number | null;
  parsedTotal: number;
  matched: boolean;
  reconciledAgainst: 'statementTotal' | 'billAmount';
  carryover: number;
  children: SplitChild[];
};

export type ExpenseSummary = {
  totalSpent: number; totalIncome: number; saved: number; invested: number;
  byCategory: { categoryId: string | null; amount: number }[];
  byMonth: { month: string; spent: number }[];
  balance?: { opening: number; closing: number; net: number } | null;
};

export type Category = { id: string; name: string; icon: string | null };

export type CategoryRule = {
  id: number;
  ruleType: 'merchant' | 'upi_note_keyword' | 'keyword';
  patternValue: string;
  categoryId: string;
  priority: number;
};

/** A liability row from GET /liabilities, enriched with computed EMI + status summary. */
export type LiabilityListItem = import('@myfinance/core').Liability & {
  emi: number | null;
  outstanding: number;
  paidPrincipal: number;
  progressPercent: number;
  monthsRemaining: number;
  nextDueDate: string | null;
};

export type LiabilityDetail = {
  liability: import('@myfinance/core').Liability;
  status: import('@myfinance/core').LoanStatus;
  schedule: import('@myfinance/core').AmortizationRow[];
};

// A triaged insight card (server: rule candidates → consolidation → LLM triage).
export type InsightOption = {
  label: string;
  tags: string[];
  categoryFix: string | null;
};

export type Insight = {
  eventId: string;
  signature: string;
  tier: 'needs_input' | 'worth_knowing';
  keep: boolean;
  lane: 'needs_input' | 'worth_knowing' | null;
  refinedTitle: string;
  refinedDetail: string;
  question: string | null;
  options: InsightOption[];
  reason: string;
  txnIds: number[];
};

export type FundDataCoverage = {
  schemeId: number;
  schemeName: string;
  amfiCode: string | null;
  hasHoldings: boolean;
  asOfDate: string | null;
  ageDays: number | null;
  refreshable: boolean;
};

export type InvestmentInsight = {
  id: string;
  kind: 'high_overlap' | 'stock_concentration' | 'cost_leak' | 'over_diversification' | 'portfolio_profile' | 'goal_drift';
  severity: 'info' | 'warn';
  title: string;
  detail: string;
  schemeIds: number[];
};

export type ReviewCardKind = 'dragging' | 'working' | 'consider' | 'data_quality';
export type ReviewCard = {
  id: string; kind: ReviewCardKind; title: string; detail: string; fundIds: number[];
  impactInr?: number | null; evidence: string[]; discussPrompt: string;
};
export type InvestmentReview = {
  cards: ReviewCard[]; summary: string; asOf: string | null; cached: boolean;
  reviewUnavailable?: boolean; reason?: string;
};
export type UniverseStatus = {
  state: 'idle' | 'running' | 'failed'; startedAt: string | null; finishedAt: string | null;
  lastError: string | null; progress: { done: number; total: number } | null; builtAt: string | null; asOf: string | null;
};
export type ThreadSummary = { id: string; title: string; snippet: string; createdAt: string; updatedAt: string };
export type HistoryMessage = {
  role: 'user' | 'assistant';
  text: string;
  steps?: string[];
  question?: { question: string; options: { label: string }[] };
};
export type ThreadDetail = { id: string; title: string; messages: HistoryMessage[] };
