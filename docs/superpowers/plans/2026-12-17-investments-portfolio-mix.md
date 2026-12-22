# Investments portfolio mix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a tabbed "Portfolio mix" card to the Investments page showing asset-class, sector, equity-type and debt/fixed-income splits, all computed server-side.

**Architecture:** A new pure core module `domain/investmentMix/` turns pre-aggregated holdings, fixed-income assets and a cash balance into one `PortfolioMix` structure. One new repo method supplies the latest bank balance. A new API service assembles inputs (summing a fund across accounts) and serves `GET /investments/mix?account=`. A new web card renders it; no business logic in the browser.

**Tech Stack:** TypeScript, Vitest, Drizzle/better-sqlite3 (repos only), Fastify, React 19 + TanStack Query + Recharts + Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-17-investments-portfolio-mix-design.md` (approved; §10 holds the settled review answers). Read it first.

## Global Constraints

- Tier T1. Groww golden-master (`packages/core/test/golden/groww.golden.test.ts`) must stay 6/6 and `packages/core/src/domain/{xirr,portfolio,returns,categorize}.ts` must have an empty diff vs `origin/main`.
- Seam invariant: no `drizzle` / `better-sqlite3` imports in `packages/core/src/domain/**`; SQL only in repositories (synchronous).
- Money stays REAL `number`. Percent fields in the API are unrounded; rounding is a UI concern.
- Do NOT reuse `buildOwnedFunds` (it keeps only the first holding per scheme); the mix service sums `getHoldings` rows per `schemeId` (spec §10.2).
- Real estate, gold and the manual `cash` asset are never read into the mix. No fallback to the manual cash asset.
- Fixtures/tests use synthetic fund names; never copy real statements or data into the repo.
- Environment: Node 22 via mise: `export PATH=/Users/vkhandelwal/.local/share/mise/installs/node/22.23.1/bin:$PATH`. Never run plain `pnpm install`. Run tests with `node_modules/.bin/vitest run <file>` inside each package (`packages/core`, `packages/api`, `apps/web`); typecheck with `node_modules/.bin/tsc --build` in graph order core → api, and `node_modules/.bin/tsc --noEmit -p .` in `apps/web`. Code runs via tsx; never compile to JS.
- No commit steps: leave changes uncommitted (the user commits). Implementers must not run `git commit`/`push`/`stash`.
- Percent denominators per view (spec §10.3): Asset class = sum of buckets present; Sector = covered equity value; Equity tab = equity value; Debt tab = each group's own total.

## Setup (before Task 1)

Create an isolated worktree from the latest `origin/main`: `git fetch origin && git worktree add -b feat/portfolio-mix .claude/worktrees/portfolio-mix origin/main`, then install from the lockfile with the repo's known-good pnpm: `node ~/.cache/node/corepack/v1/pnpm/10.4.1/dist/pnpm.cjs install --frozen-lockfile --config.manage-package-manager-versions=false` (run inside the worktree). Run the baseline: core, api, web suites green and `groww.golden` 6/6 before any change. All paths below are relative to the worktree.

## Review Focus

1. One fund held in two accounts under All accounts is counted once, with the summed value (Task 7).
2. Sector weights that sum below 100 (remainder → Other) or above 100 (no negative Other), and a fund whose snapshot is empty (Task 4).
3. Holdings with zero units are dropped; a fund valued at cost (no AMFI code) still counts and is noted (Tasks 2, 7).
4. A person chip with no fixed-income asset and no cash, and an account with no investments at all: no NaN, no empty donut, clear empty states (Tasks 5, 9).
5. Legend percentages always sum to 100 after rounding (Task 8).

## File structure

- Create `packages/core/src/domain/investmentMix/{types,fundType,assetClassMix,typeBreakdown,sectorMix,computePortfolioMix,index}.ts`
- Modify `packages/core/src/index.ts` (export the module), `packages/core/src/repositories/{types,expenseTransactionRepo}.ts` (one method)
- Create `packages/api/src/lib/portfolioMixService.ts`; modify `packages/api/src/routes/investments.ts` (one route)
- Create `apps/web/src/features/investments/{mixView.ts,PortfolioMixCard.tsx}`; modify `apps/web/src/lib/{queryKeys,hooks}.ts`, `apps/web/src/types.ts`, `apps/web/src/features/investments/InvestmentsPage.tsx`
- Tests listed per task.

---

### Task 1: Fund-type classifiers

**Files:**
- Create: `packages/core/src/domain/investmentMix/fundType.ts`
- Test: `packages/core/test/unit/investmentMix.fundType.test.ts`

**Interfaces:**
- Consumes: `inferSubCategory(name): { key, label } | null` from `../investmentAnalysis/subCategory` (do not edit that file).
- Produces:
  ```ts
  export type FundType = { key: string; label: string };
  export function equityFundType(schemeName: string, storedSubCategory: string | null): FundType;
  export function debtFundType(schemeName: string): FundType;
  ```

Rules (spec §4.4, §4.5). Equity: if `inferSubCategory(name)` is `elss` or `index` it wins; else the stored sub-category (normalised: lower-case, strip spaces/hyphens/ampersands, matched to the type keys) ; else the name rule if it is an equity type; else `other_equity`. Labels: ELSS, Index, Large cap, Large and mid cap, Mid cap, Small cap, Flexi cap, Multi cap, Focused, Value and contra, Other equity. Debt (ordered, first match wins): overnight|liquid → "Overnight and liquid"; ultra short → "Ultra short"; low duration → "Low duration"; money market → "Money market"; short term|short duration → "Short duration"; banking and PSU → "Banking and PSU"; corporate bond → "Corporate bond"; gilt → "Gilt"; dynamic bond → "Dynamic bond"; credit risk → "Credit risk"; floater → "Floater"; else "Other debt".

- [ ] **Step 1: Write the failing test** with a table (synthetic names) asserting `equityFundType(name, stored).label`:
  `('Test Nifty 50 Index Fund Direct Growth','Large Cap') → 'Index'`; `('Test ELSS Tax Saver Fund','ELSS') → 'ELSS'`; `('Test Tax Saver Fund', null) → 'ELSS'`; `('Test Small Cap Fund', null) → 'Small cap'`; `('Test Bluechip Fund', null) → 'Large cap'`; `('Test Fund', 'Flexi Cap') → 'Flexi cap'`; `('Test Midcap Fund','Mid Cap') → 'Mid cap'`; `('Test Opportunities Fund', null) → 'Other equity'`; `('Test ELSS Index Fund', null) → 'ELSS'` (existing rule order); `('Test Large Cap Index Fund','Large Cap') → 'Index'`. And `debtFundType(name).label`: `'Test Short Term Fund Direct Growth' → 'Short duration'`, `'Test Liquid Fund' → 'Overnight and liquid'`, `'Test Corporate Bond Fund' → 'Corporate bond'`, `'Test Gilt Fund' → 'Gilt'`, `'Test Banking and PSU Debt Fund' → 'Banking and PSU'`, `'Test Strategy Fund' → 'Other debt'`.
- [ ] **Step 2:** Run `node_modules/.bin/vitest run test/unit/investmentMix.fundType.test.ts` (in `packages/core`). Expected: FAIL (module missing).
- [ ] **Step 3:** Implement both functions in `fundType.ts` (ordered rule array for debt; a small key→label map for equity).
- [ ] **Step 4:** Re-run. Expected: PASS.
- [ ] **Step 5:** From the real fund names in a **scratch copy** of the user's `demo.db` (`sqlite3 demo.db ".backup '<scratchpad>/x.db'"`, then `select distinct scheme_name, sub_category from investment_schemes`), confirm each existing fund lands in a sensible type; add any mismatch as a new synthetic test row (never commit real names or the copy). Delete the scratch copy afterwards.

### Task 2: Types and asset-class mix

**Files:**
- Create: `packages/core/src/domain/investmentMix/types.ts`, `assetClassMix.ts`
- Test: `packages/core/test/unit/investmentMix.assetClass.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type MixHolding = {
    schemeId: number; schemeName: string;
    category: 'equity' | 'debt' | 'hybrid' | 'other' | null;
    subCategory: string | null;
    valueInr: number;            // already summed across accounts, > 0
    valuedAtCost: boolean;       // scheme has no AMFI code
    snapshot: { sector: string | null; weightPct: number }[] | null;
  };
  export type MixFixedAsset = { assetId: number; assetClass: 'fd' | 'ppf' | 'epf' | 'nps'; name: string; valueInr: number; valuationStrategy: 'computed' | 'manual' | 'market' };
  export type MixCashInput = { valueInr: number; asOf: string } | null;
  export type PortfolioMixInput = { holdings: MixHolding[]; fixedAssets: MixFixedAsset[]; cash: MixCashInput; today: string };
  export type MixBucketKey = 'equity' | 'hybrid' | 'debt' | 'fixed_income' | 'cash' | 'unclassified';
  export type MixFundRef = { schemeId: number; name: string; valueInr: number; typeLabel?: string };
  export type MixSlice = { key: MixBucketKey; label: string; valueInr: number; pct: number; funds?: MixFundRef[] };
  export type TypeBucket = { key: string; label: string; valueInr: number; pct: number; funds: MixFundRef[] };
  export type SectorBucket = { key: string; valueInr: number; pct: number };
  export type PortfolioMix = {
    asOf: string; totalInr: number;
    assetClass: MixSlice[];
    cash: { valueInr: number; asOf: string; staleDays: number } | null;
    sector: { equityInr: number; coveredInr: number; coveragePct: number; uncovered: MixFundRef[]; buckets: SectorBucket[] };
    equity: { totalInr: number; buckets: TypeBucket[] };
    debt: { funds: { totalInr: number; buckets: TypeBucket[] }; fixedIncome: { totalInr: number; items: MixFixedAsset[] } };
    notes: string[];
  };
  ```
- Produces (`assetClassMix.ts`): `export function buildAssetClassMix(input: PortfolioMixInput): { totalInr: number; slices: MixSlice[]; cash: PortfolioMix['cash'] }`.

Rules (spec §4.1-4.2): equity/hybrid/debt from `category`; `other`/null → `unclassified`; fixed income = sum of `fixedAssets`; cash from `input.cash`. Slices only when value > 0, fixed order Equity, Hybrid and arbitrage, Debt funds, Fixed income, Cash, Unclassified; `pct = value / total * 100` (0 when total is 0). `hybrid` and `unclassified` slices carry `funds` (sorted by value desc), each with `typeLabel = inferSubCategory(name)?.label` when the name rule recognises one (e.g. "arbitrage"), so the drill-down can show value and type. `cash.staleDays` = whole days from `cash.asOf` to `today`.

- [ ] **Step 1: Write the failing test** using the spec's figures as inputs: equity ₹4,188,119 (two funds), hybrid ₹892,282 (3 arbitrage funds), debt ₹215,129, one PPF ₹1,473,886, cash `{ valueInr: 678843.54, asOf: '2026-10-22' }`, today `'2026-12-17'`. Assert: total = 7,448,259.54 (±0.01); slice order and keys; equity pct ≈ 56.2 (±0.1), hybrid ≈ 12.0, debt ≈ 2.9, fixed_income ≈ 19.8, cash ≈ 9.1; pcts sum to 100 (±1e-9); hybrid slice lists its 3 funds sorted by value; `cash.staleDays === 56`. Also: empty input → `totalInr 0`, `slices []`, `cash null`, no NaN; a `category: null` holding with value 500 → an `unclassified` slice listing it.
- [ ] **Step 2:** Run the file. Expected: FAIL.
- [ ] **Step 3:** Write `types.ts` as above and implement `buildAssetClassMix`.
- [ ] **Step 4:** Re-run. Expected: PASS.

### Task 3: Equity and debt type breakdowns

**Files:**
- Create: `packages/core/src/domain/investmentMix/typeBreakdown.ts`
- Test: `packages/core/test/unit/investmentMix.breakdown.test.ts`

**Interfaces:**
- Consumes: `MixHolding`, `MixFixedAsset`, `TypeBucket` (Task 2); `equityFundType`, `debtFundType` (Task 1).
- Produces:
  ```ts
  export function buildEquityBreakdown(holdings: MixHolding[]): { totalInr: number; buckets: TypeBucket[] };
  export function buildDebtBreakdown(holdings: MixHolding[], fixedAssets: MixFixedAsset[]):
    { funds: { totalInr: number; buckets: TypeBucket[] }; fixedIncome: { totalInr: number; items: MixFixedAsset[] } };
  ```

Rules: equity breakdown covers `category === 'equity'` only; debt covers `category === 'debt'` only (hybrid/other excluded, spec §10.7). Buckets sorted by value desc, each with its funds sorted desc; `pct` is of that breakdown's own total (equity total / debt-funds total); `items` sorted by value desc.

- [ ] **Step 1: Write the failing test.** Equity holdings from the spec's figures (names synthetic): ELSS 1,413,273 (three funds), Small cap 1,368,350, Large cap 653,815, Index 559,457 (an index fund stored as 'Large Cap'), Mid cap 120,144, Flexi cap 73,079 → equity total 4,188,118 (±1), bucket order ELSS, Small cap, Large cap, Index, Mid cap, Flexi cap; ELSS pct ≈ 33.7 and Small cap ≈ 32.7 (±0.1); hybrid and debt holdings are ignored. Debt: one 'Short Term Fund' 215,129 → one bucket 'Short duration' pct 100; fixed income: PPF 1,473,886 and an FD 500,000 → total 1,973,886, items sorted FD-after-PPF. Empty inputs → totals 0, no buckets.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement both functions (group by `FundType.key`).
- [ ] **Step 4:** Run. Expected: PASS.

### Task 4: Sector mix

**Files:**
- Create: `packages/core/src/domain/investmentMix/sectorMix.ts`
- Test: `packages/core/test/unit/investmentMix.sector.test.ts`

**Interfaces:**
- Consumes: `MixHolding`, `SectorBucket`, `MixFundRef` (Task 2).
- Produces: `export function buildSectorMix(holdings: MixHolding[]): PortfolioMix['sector']` and `export const SECTOR_TOP_N = 8`.

Rules (spec §4.3, §10.4): only `category === 'equity'` funds; a fund with a null or empty `snapshot` goes to `uncovered` and contributes nothing to `coveredInr`; for covered funds, each snapshot row adds `valueInr * weightPct / 100` to its sector (null sector or the label `Unspecified` → `Other`); the part below 100% adds `valueInr * (100 - sumWeights) / 100` to `Other` (never negative: when weights sum over 100 add nothing); `pct` = bucket value / `coveredInr * 100`; keep the top 8 named sectors by value and fold the rest into `Other`; `Other` is always last; `coveragePct = coveredInr / equityInr * 100` (0 when no equity).

- [ ] **Step 1: Write the failing test** (synthetic): fund A value 1,000,000 with weights Financial 60, Technology 30, `{sector: null, weight: 5}` → Financial 600,000, Technology 300,000, Other 100,000 (5% null + 5% below 100), coveredInr 1,000,000, pcts 60/30/10. Fund B value 500,000 with no snapshot → in `uncovered`, `coveragePct ≈ 66.7`. A fund with weights summing 104 → Other gets only the null/Unspecified rows, no negative bucket. A hybrid arbitrage fund with a snapshot is ignored. 10 distinct sectors → 8 named + `Other` (Other = the 2 smallest + remainder). No equity → `equityInr 0`, `buckets []`, `coveragePct 0`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `buildSectorMix`.
- [ ] **Step 4:** Run. Expected: PASS.

### Task 5: Assembly and notes

**Files:**
- Create: `packages/core/src/domain/investmentMix/computePortfolioMix.ts`, `index.ts`
- Modify: `packages/core/src/index.ts` (add `export * from './domain/investmentMix';` following the file's existing export style)
- Test: `packages/core/test/unit/investmentMix.compute.test.ts`

**Interfaces:**
- Consumes: Tasks 2-4.
- Produces: `export function computePortfolioMix(input: PortfolioMixInput): PortfolioMix` (also re-export all types and `buildSectorMix`, `equityFundType`, `debtFundType` from `index.ts`).

`asOf` = `input.today`. `notes` (strings, in this order, each only when applicable): hybrid funds excluded from sector/equity/debt tabs when any hybrid fund exists; "valued at cost: <names>" when any held fund has `valuedAtCost`; "Cash balance is N days old. Import a newer statement." when `cash.staleDays > 35`; funds without holdings data when `sector.uncovered` is non-empty.

- [ ] **Step 1: Write the failing test** using one combined input (all spec figures from Tasks 2-3 plus a snapshot on each equity fund except one): assert `totalInr` equals the asset-class total; `assetClass` slices equal `buildAssetClassMix`'s; the equity total equals the equity slice value; every section present; `notes` includes the hybrid note, the stale-cash note (staleDays 56), and the uncovered-funds note; a `valuedAtCost` debt fund adds the cost note naming it. Edge: empty input returns a structurally complete object (empty arrays, zero totals, `cash null`, `notes []`) with no NaN anywhere (`JSON.stringify` contains no `null` for numbers; assert with a recursive number check).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `computePortfolioMix` composing the three builders; write `index.ts` exports.
- [ ] **Step 4:** Run the file, then the full `packages/core` suite and `node_modules/.bin/tsc --noEmit -p .`. Expected: all PASS, no new type errors; Groww golden 6/6.

### Task 6: Latest bank balance repo method

**Files:**
- Modify: `packages/core/src/repositories/types.ts` (add to `ExpenseTransactionRepo`), `packages/core/src/repositories/expenseTransactionRepo.ts`
- Test: `packages/core/test/unit/expenseTxRepo.latestBalances.test.ts` (mirror the setup helper in `expenseTxRepo.balance.test.ts`)
- Also: add a throwing/no-op stub for the new method to any hand-written fake `ExpenseTransactionRepo` that fails typecheck (grep `packages/*/test`).

**Interfaces:**
- Produces: `latestBalances(): { accountId: number | null; balance: number; asOf: string }[]` — one entry per distinct `account_id` (NULL is its own group), taken from the last top-level row (`parent_transaction_id IS NULL`) with a non-null `balance`, ordered by (`transaction_date`, `id`) descending; groups with no balance rows are omitted.

- [ ] **Step 1: Write the failing test**: rows on two dates with balances 900 then 1400 → one entry `{ accountId: null, balance: 1400, asOf: <later date> }`; two rows on the same date → the higher `id` wins; a child row (`parent_transaction_id` set) with a later date and a balance is ignored; rows with null balance are ignored; two different `account_id` values → two entries; empty table → `[]`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the method in the repo (SQL in the repo only; synchronous).
- [ ] **Step 4:** Run the test and the full core suite. Expected: PASS.

### Task 7: API service and route

**Files:**
- Create: `packages/api/src/lib/portfolioMixService.ts`
- Modify: `packages/api/src/routes/investments.ts` (add one route)
- Test: `packages/api/test/investments.mix.test.ts` (seed with `app.sqlite.prepare(...)` as `investments.analysis.test.ts` does; no network)

**Interfaces:**
- Consumes: `computePortfolioMix`, `getHoldings`, `getAllAssets` from `@myfinance/core`; `Repos` from `../plugins/db`; `app.repos.expenseTxRepo.latestBalances()` (Task 6); `app.repos.schemeHoldingsRepo.getLatestSnapshot(schemeId)`; `app.repos.accountRepo.list({ domain: 'investment' })`.
- Produces: `export async function getPortfolioMix(repos: Repos, account?: string, navLookup?: NavLookup, today?: Date): Promise<PortfolioMix>` and route `GET /investments/mix?account=` → `{ data: PortfolioMix }`.

Behaviour: (1) `getHoldings(portfolioDeps, account ? { account } : {})`; drop rows with `currentValue <= 0`; group by `schemeId` summing `currentValue` (this is the fix for buildOwnedFunds' first-wins); `valuedAtCost = !scheme.amfiCode`; `snapshot` from `getLatestSnapshot` (null when empty). (2) Fixed assets: `getAllAssets(netWorthDeps, filters)` with deps assembled exactly as `routes/assets.ts` does (a small duplicate block is accepted; do not edit that file), keep `assetClass` in `fd|ppf|epf|nps`; when `account` is given, resolve the chip name to an account id by matching `accountRepo.list({ domain: 'investment' })` label, and pass `{ account: id }`; an unmatched chip → no fixed assets. (3) Cash only when no `account` is given: sum of `latestBalances()` balances, `asOf` = the latest date among them; none → `null`. (4) `today` = local date string. Pass everything to `computePortfolioMix`.

- [ ] **Step 1: Write the failing tests.** Seed (all through SQL): scheme 1 (equity, amfi null) held in accounts `A` and `B` (units/amount via two PURCHASE rows each, same scheme) plus a snapshot of two sector rows for scheme 1; a hybrid scheme; a debt scheme; one investment account row labelled `A` with a PPF asset (computed, with a contribution, or manual with a valuation) and one fixed-income asset in an account labelled `B`; expense `transactions` rows with balances (parent and null-balance rows to prove they are skipped). Assert: under All accounts the equity bucket value for scheme 1 equals the SUM of both accounts' values (not one); sector bucket values use the summed value; `GET ?account=A` includes only A's holdings and only the PPF whose account label is `A`, and `cash` is `null`; unknown chip → empty `assetClass` and `totalInr 0` with HTTP 200; cash under All equals the latest balance and `asOf` its date; a fully-redeemed scheme (net units 0) is absent; a scheme with null `amfi_code` appears in `notes` as valued at cost; the response `data` has all top-level keys of `PortfolioMix`.
- [ ] **Step 2:** Run `node_modules/.bin/vitest run test/investments.mix.test.ts` in `packages/api`. Expected: FAIL (404 / missing).
- [ ] **Step 3:** Implement the service and register the route next to `/investments/allocation` (same `{ data }` envelope).
- [ ] **Step 4:** Run the test, the full api suite, and `node_modules/.bin/tsc --build` in `packages/api`. Expected: PASS, clean.

### Task 8: Web data layer and view helpers

**Files:**
- Create: `apps/web/src/features/investments/mixView.ts`
- Modify: `apps/web/src/lib/queryKeys.ts` (add `portfolioMix: (account?: string) => ['investments', 'mix', account ?? 'all'] as const`), `apps/web/src/lib/hooks.ts` (add `usePortfolioMix(account?: string)` mirroring `useAllocation`, calling `/investments/mix`), `apps/web/src/types.ts` (re-export `PortfolioMix` and the mix types from `@myfinance/core`, following the file's existing core type imports)
- Test: `apps/web/test/mixView.test.ts`

**Interfaces:**
- Produces (`mixView.ts`):
  ```ts
  export const MIX_TABS = ['assetClass', 'sector', 'equity', 'debt'] as const;
  export type MixTab = (typeof MIX_TABS)[number];
  export const MIX_TAB_STORAGE_KEY = 'myfinance.investments.mixTab.v1';
  export function roundPercents(values: number[]): number[];          // largest-remainder to whole numbers, sums to 100 when sum(values) > 0
  export function loadMixTab(): MixTab;                                // localStorage in try/catch, default 'assetClass'
  export function saveMixTab(tab: MixTab): void;                       // try/catch, never throws
  export const MIX_COLORS: Record<string, string>;                     // bucket key → hex (equity #257de0, hybrid #6a4ce2, debt #00b894, fixed_income #f2a600, cash #878787, unclassified #b3b3b3)
  ```

- [ ] **Step 1: Write the failing test**: `roundPercents([56.23, 11.98, 2.89, 19.79, 9.11])` → `[56, 12, 3, 20, 9]` (sum 100); `roundPercents([33.4, 33.3, 33.3])` sums to 100; `roundPercents([])` → `[]`; `roundPercents([0, 0])` → `[0, 0]`; `loadMixTab()` returns `'assetClass'` when storage is empty, throws, or holds an unknown value; `saveMixTab('sector')` then `loadMixTab()` → `'sector'` (use `vi.stubGlobal('localStorage', ...)`), and a throwing `setItem` does not throw.
- [ ] **Step 2:** Run in `apps/web`. Expected: FAIL.
- [ ] **Step 3:** Implement the helpers, the query key, the hook, and the type re-exports.
- [ ] **Step 4:** Run the test and `node_modules/.bin/tsc --noEmit -p .` in `apps/web`. Expected: PASS; the only tolerated type errors are ones already present on `origin/main`.

### Task 9: Card component and page integration

**Files:**
- Create: `apps/web/src/features/investments/PortfolioMixCard.tsx`
- Modify: `apps/web/src/features/investments/InvestmentsPage.tsx` (render the card between the KPI strip block and `<FundDataStatus />`)
- Test: `apps/web/test/PortfolioMixCard.test.tsx` (props-driven; follow `SplitPanel.test.tsx`)

**Interfaces:**
- Consumes: `PortfolioMix` (Task 5), `usePortfolioMix`, `MIX_TABS`, `roundPercents`, `loadMixTab`, `saveMixTab`, `MIX_COLORS` (Task 8); existing `Card`, `Badge`, `DataState`, `formatINR`/compact formatter from `../../lib/format`.
- Produces: `export function PortfolioMixCard({ mix, scopeLabel }: { mix: PortfolioMix; scopeLabel: string }): JSX.Element` (presentational) and the page wiring: `const mix = usePortfolioMix(account);` rendered inside `DataState` with `mix.data`.

Behaviour (spec §4.3, mockup "Option B"): header "Portfolio mix" + scope label; four tab buttons (Asset class, Sector, Equity, Debt and fixed income), active tab from `loadMixTab()` and saved on change; Asset class = Recharts donut (explicit `MIX_COLORS`) + legend rows (label, ₹ value in lakh/crore, whole-number % via `roundPercents`), hybrid and unclassified rows expandable to list their funds, a cash line with "as of <date>" and the stale warning when `notes` has it; Sector = bars for `sector.buckets` with coverage subtitle and an amber line listing `uncovered` funds and values; Equity = bars with value and % per type, each expandable to its funds, plus the one-line ELSS note; Debt and fixed income = two groups (debt-fund types, then fixed-income items with `Badge` for the valuation strategy) with a quiet "Add one" link to open the existing add-investment flow (pass an `onAddInvestment` callback prop) when `fixedIncome.items` is empty. Footer renders `notes`. Empty state when `totalInr === 0`: "No investments to show yet." Percent denominators are stated in each tab's subtitle.

- [ ] **Step 1: Write the failing tests** with a fixture `PortfolioMix` built from the spec's figures: all four tab buttons render; default tab shows legend labels Equity / Hybrid and arbitrage / Debt funds / Fixed income / Cash and whole-number percents that sum to 100; clicking Sector shows the covered subtitle and the uncovered-fund warning; clicking Equity shows the ELSS bar and clicking it reveals its funds; Debt tab shows both groups and the "Add one" link when no fixed income (and calls `onAddInvestment` when clicked); the stale-cash text appears when the note is present; `totalInr: 0` renders the empty state and no tab content crashes; the chosen tab persists (render, switch tab, remount → same tab).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `PortfolioMixCard` and wire it into the page (loading and error through `DataState`, retry via `mix.refetch`).
- [ ] **Step 4:** Run the new test, the full web suite, and `node_modules/.bin/tsc --noEmit -p .`. Expected: PASS; no new type errors.

### Task 10: Gates, live check and docs

**Files:**
- Modify: `docs/manual_testing/MANUAL_TEST_PLAN.md` (new section "Investments portfolio mix"), `docs/superpowers/MASTER_PLAN.md` (§8 entry)

- [ ] **Step 1: Gates.** Run all suites (core, agents, api, mcp, agent-harness, web) green; `groww.golden` 6/6; `git diff origin/main -- packages/core/src/domain/xirr.ts packages/core/src/domain/portfolio.ts packages/core/src/domain/returns.ts packages/core/src/domain/categorize.ts` empty; `grep -rnE "from ['\"](drizzle|better-sqlite3)" packages/core/src/domain` shows nothing new; `tsc --build` clean apart from errors already on `origin/main`.
- [ ] **Step 2: Live check on a copy.** Back up the real database (`sqlite3 demo.db ".backup '<scratchpad>/live.db'"`), start the worktree API against the copy on a free port (not 3001 or 3011 if taken), call `GET /investments/mix` and verify against the DB: slice values sum to `totalInr`; the Equity slice equals the sum of equity-category holdings; no fund appears in two slices; cash equals the latest `transactions.balance`; the sector `coveredInr` + `uncovered` values equal the equity value. Then open the page in the browser and check each tab against the numbers. Delete the copy afterwards. Report any difference; do not "fix" it silently.
- [ ] **Step 3: Docs.** Add the manual test section (each tab, account chips, stale cash note, empty portfolio) and the MASTER_PLAN §8 entry (what was built, gates, deferred items from the spec's §11). Stop and report that nothing is committed.
