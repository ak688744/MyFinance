export const CORE_VERSION = '0.0.0';

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------
export { createDb, type Db } from './db/client';
export { runMigrations } from './db/migrate';
export { seedDatabase } from './db/seed';
export * as schema from './db/schema';
export { starterCategories, type StarterCategory } from './data/starterCategories';
export { encryptSecret, decryptSecret } from './db/crypto';

// ---------------------------------------------------------------------------
// Repositories — factories + interface types
// ---------------------------------------------------------------------------
export { makeInvestmentTxRepo } from './repositories/investmentTxRepo';
export { makeSchemeRepo } from './repositories/schemeRepo';
export { makeHoldingsRepo } from './repositories/holdingsRepo';
export { makeCategoryRepo } from './repositories/categoryRepo';
export { makeCategoryRuleRepo } from './repositories/categoryRuleRepo';
export { makeExpenseTransactionRepo } from './repositories/expenseTransactionRepo';
export { makeImportHistoryRepo } from './repositories/importHistoryRepo';
export { makeAccountRepo } from './repositories/accountRepo';
export { makeAssetRepo } from './repositories/assetRepo';
export { makeAssetContributionRepo } from './repositories/assetContributionRepo';
export { makeAssetRateRepo } from './repositories/assetRateRepo';
export { makeAssetValuationRepo } from './repositories/assetValuationRepo';
export { makeLiabilityRepo } from './repositories/liabilityRepo';
export { makeAiProviderRepo } from './repositories/aiProviderRepo';
export { makeAiModelRepo } from './repositories/aiModelRepo';
export { makeAiTaskRouteRepo } from './repositories/aiTaskRouteRepo';
export { makeAiUsageRepo } from './repositories/aiUsageRepo';
export { makeExpenseInsightTriageRepo } from './repositories/expenseInsightTriageRepo';
export { makeSchemeFundamentalsRepo } from './repositories/schemeFundamentalsRepo';
export { makeSchemeHoldingsRepo } from './repositories/schemeHoldingsRepo';
export { makePerformanceUniverseRepo } from './repositories/performanceUniverseRepo';
export { makeInvestmentReviewCacheRepo } from './repositories/investmentReviewCacheRepo';
export { makeCandidateDetailsRepo } from './repositories/candidateDetailsRepo';

export type {
  InvestmentTxRepo,
  SchemeRepo,
  HoldingsRepo,
  CategoryRepo,
  CategoryRuleType,
  StoredCategoryRule,
  CategoryRuleRepo,
  ExpenseTransactionRepo,
  ImportHistoryRepo,
  ImportRecord,
  AccountRepo,
  AssetRepo,
  AssetContributionRepo,
  AssetRateRepo,
  AssetValuationRepo,
  LiabilityRepo,
  AiDialect,
  AiProviderRow,
  AiModelRow,
  AiTaskRouteRow,
  AiUsageEventRow,
  AiProviderRepo,
  AiModelRepo,
  AiTaskRouteRepo,
  AiUsageRepo,
  ExpenseInsightTriageRow,
  ExpenseInsightTriageRepo,
  SchemeFundamentalsRepo,
  SchemeHoldingsRepo,
  PerformanceUniverseRepo,
  UniverseSnapshot,
  UniverseMeta,
  PerformanceWithName,
  InvestmentReviewCacheRepo,
  InvestmentReviewCacheRow,
  CandidateDetailsRepo,
  CandidateDetailsRow,
} from './repositories/types';

// ---------------------------------------------------------------------------
// Domain — xirr / returns / portfolio
// ---------------------------------------------------------------------------
export {
  calculateXIRR,
  parseDate,
  yearsBetween,
  formatDate,
} from './domain/xirr';

export {
  getPeriodReturns,
  getPeriodStartDate,
} from './domain/returns';

export {
  getPortfolioSummary,
  getHoldings,
  getAssetAllocation,
  getAccounts,
  getPortfolioSummaryForPeriod,
  getHoldingsForPeriod,
  getRedemptionsForPeriod,
} from './domain/portfolio';

// ---------------------------------------------------------------------------
// Domain — categorization
// ---------------------------------------------------------------------------
export {
  resolveCategoryFromRules,
  extractMerchantKey,
  extractUpiNoteKeyword,
  createCategorizationInput,
  recategorizeNonManualTransactions,
  createRule,
  updateRuleCategory,
  deleteRule,
  saveCategoryMemoryRule,
  slugifyCategoryName,
} from './domain/categorize';

export type {
  CategoryResolution,
  CategorizationInput,
  RecategorizeDeps,
} from './domain/categorize';

// ---------------------------------------------------------------------------
// Domain — tags
// ---------------------------------------------------------------------------
export {
  normalizeTags,
  parseTags,
  serializeTags,
  mergeTags,
  removeTagFrom,
} from './domain/tags';

export type { Tag, TagSource } from './domain/tags';

// ---------------------------------------------------------------------------
// Domain — expense insights
// ---------------------------------------------------------------------------
export {
  computeExpenseInsights,
  LOOKBACK_MONTHS,
  NEW_SPEND_MIN_INR,
  NEW_SPEND_TOP_N,
  ABNORMAL_RATIO,
  ABNORMAL_MIN_JUMP_INR,
} from './domain/insights/expenseInsights';

export type {
  Insight,
  InsightType,
  InsightTxn,
  InsightInput,
} from './domain/insights/expenseInsights';

export { consolidateInsights } from './domain/insights/consolidateInsights';
export type {
  ConsolidationTxn,
  RuleSignal,
  InsightEvent,
} from './domain/insights/consolidateInsights';

// ---------------------------------------------------------------------------
// Domain — NAV + AMFI
// ---------------------------------------------------------------------------
export {
  getLatestNAV,
  getNAVForDate,
  getNAVHistory,
  searchSchemes,
  getSchemeInfo,
  clearCache,
  type NAVData,
  type SchemeInfo,
} from './domain/nav/navService';

export {
  autoMatchAmfiCodes,
  verifySchemeNAV,
} from './domain/amfiMatcher';

// ---------------------------------------------------------------------------
// Domain — valuation / loans / net-worth (L1.5)
// ---------------------------------------------------------------------------
export {
  valueAsset,
  valueComputedAsset,
  valueManualAsset,
  compoundContribution,
  type AssetInputs,
} from './domain/valuation';

export {
  computeEmi,
  amortizationSchedule,
  loanStatus,
} from './domain/loans/amortization';

export {
  getAllAssets,
  getNetWorth,
  getNetWorthHistory,
  type NetWorthDeps,
  type NetWorthHistoryDeps,
  type NetWorthFilters,
} from './domain/networth/networth';

// ---------------------------------------------------------------------------
// Domain — fund data ingestion (L4.1)
// ---------------------------------------------------------------------------
export { resolveFundDataAdapter } from './domain/fundData/registry';
export { FetchedFundDataSchema } from './domain/fundData/types';
export type { FundDataAdapter } from './domain/fundData/types';
export { parseGrowwFundData, fetchGrowwFundData } from './domain/fundData/groww';
export { parseTickertapeFundData, fetchTickertapeFundData } from './domain/fundData/tickertape';
export { parseKuveraFundData, fetchKuveraFundData } from './domain/fundData/kuvera';
export { mergeFundData } from './domain/fundData/merge';
export { ingestFundData } from './domain/fundData/ingest';
export type { IngestFundDataDeps } from './domain/fundData/ingest';

// ---------------------------------------------------------------------------
// Domain — investment analysis (L4.1)
// ---------------------------------------------------------------------------
export {
  fundOverlap,
  overlapMatrix,
  portfolioLookthrough,
  portfolioConcentration,
  detectRedundancy,
  inferSubCategory,
  inferPortfolioProfile,
  portfolioCost,
  checkGoalFit,
  computeInvestmentInsights,
  HIGH_OVERLAP_THRESHOLD_PCT,
  SINGLE_STOCK_CONCENTRATION_PCT,
  COST_LEAK_MIN_INR,
  OVER_DIVERSIFICATION_CATEGORY_MIN,
} from './domain/investmentAnalysis';
export type {
  OwnedFund,
  OverlapResult,
  LookthroughResult,
  LookthroughBucket,
  ConcentrationResult,
  RedundancyResult,
  SubCategory,
  InferredProfile,
  CostResult,
  GoalFitProfile,
  GoalFitResult,
  InvestmentInsight,
  InvestmentInsightInput,
} from './domain/investmentAnalysis';

// ---------------------------------------------------------------------------
// Domain — performance review (L4.1 step 2)
// ---------------------------------------------------------------------------
export * from './domain/performance';
export * from './domain/investmentMix';
export { nameTokens, tokenOverlap } from './domain/fundData/resolve';

// ---------------------------------------------------------------------------
// Import — parsers
// ---------------------------------------------------------------------------
export {
  parseHdfcStatementXls,
  type ParsedTransaction,
} from './import/hdfcParser';

export {
  parseGrowwTransactionXls,
  type ParsedMutualFundTransaction,
  type ParsedTransactionData,
} from './import/transactionParser';

export {
  parseGrowwHoldingsXls,
  type HoldingCategory,
  type ParsedHolding,
  type ParsedHoldingsData,
} from './import/holdingsParser';

// ---------------------------------------------------------------------------
// Import — orchestration
// ---------------------------------------------------------------------------
export {
  importTransactions,
  type ImportTransactionsResult,
  type ImportTransactionsDeps,
} from './import/importTransactions';

export {
  importHoldings,
  type ImportHoldingsResult,
  type ImportHoldingsDeps,
} from './import/importHoldings';

export {
  importInvestmentTransactions,
  // Renamed to avoid collision with importTransactions' ImportTransactionsResult.
  type ImportTransactionsResult as ImportInvestmentTransactionsResult,
  type ImportInvestmentTransactionsDeps,
} from './import/importInvestmentTransactions';

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------
export type {
  TransactionType,
  InvestmentTransaction,
  TransactionSummary,
  Scheme,
  CashFlow,
  Period,
  PeriodReturns,
  PortfolioSummary,
  PeriodRedemption,
  Holding,
  AssetAllocation,
  TransactionWithSchemeMeta,
  NavLookup,
  AccountDomain,
  Account,
  AssetClass,
  ValuationStrategy,
  IngestionMode,
  CompoundingFrequency,
  AssetParams,
  Asset,
  AssetContribution,
  AssetRate,
  AssetValuation,
  Liability,
  ValuedAsset,
  AmortizationRow,
  LoanStatus,
  NetWorthClassBreakdown,
  NetWorthSummary,
  NetWorthPoint,
  MarketCapBucket,
  FundDataSource,
  FundPlanType,
  SchemeFundamentals,
  StoredFundHolding,
  FetchedFundData,
  UniverseFund,
  FundPerformanceRow,
  CategoryStatRow,
  NavPoint,
} from './types';

export { parseCasText, CasParseError } from './import/casParser';
export type { ParsedCas, CasFolio, CasRow } from './import/casParser';
export { classifyCasFolio } from './import/casClassify';
export type { CasTx } from './import/casClassify';
export { buildCasImport, CasImportError } from './import/casReconcile';
export type { ParsedCasImport } from './import/casReconcile';
export { importCas, inferCategory, cleanSchemeTitle, CasServiceError } from './import/importCas';
export type { ImportCasDeps, ImportCasResult } from './import/importCas';
