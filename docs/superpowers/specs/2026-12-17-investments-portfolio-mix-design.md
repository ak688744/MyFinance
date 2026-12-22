# Investments page — Portfolio mix design

**Date:** 2026-12-17 · **Tier:** T1 (confirmed by the user) · **Status:** draft for review, not committed

## 1. Intent

The Investments page shows holdings and returns but not *how the money is spread*. The user wants
four extra views of that, in one place on the page:

1. **Asset class split** — Equity, Debt, Fixed income (plus the other buckets in §4.1).
2. **Sector split** — which sectors the equity funds are exposed to.
3. **Equity split** — what kinds of equity funds make up the equity.
4. **Debt split** — what kinds of debt funds, and the fixed-income assets, make up the rest.

Why: a single-user wealth manager should answer "am I too exposed to small caps / financials / not
enough debt?" at a glance, from data the app already holds.

## 2. Goals / non-goals / anti-goals

**Goals**
- One tabbed **Portfolio mix** card under the KPI strip (user chose the single tabbed card over four
  separate cards): tabs **Asset class · Sector · Equity · Debt and fixed income**.
- Every view follows the page's account chips (All / each person).
- Numbers are traceable to funds: clicking a bar or slice lists the funds behind it.
- Honest about gaps: coverage notes, "as of" dates, no fabricated precision.

**Non-goals (v1)**
- Real estate and gold are **not mapped or shown** in the mix, and there is **no toggle** for them (user decision).
- Market-cap (large/mid/small *of the stocks inside*) view: the stored market-cap field is empty for every holding, so it cannot be built without new data. The equity tab uses **fund type** instead (user decision).
- Debt credit quality / maturity buckets: not stored.
- Rebalancing targets, history/trend of the mix, MCP/agent tool for the mix.

**Anti-goals** (a failure even if it "works")
- Double-counting (a fund or asset appearing in two slices; the manual cash asset *and* the bank balance).
- Arbitrage funds' hedged futures/cash positions polluting the sector view.
- Changing XIRR/portfolio/returns/categorize code or the Groww golden-master.
- Business logic in the browser.

## 3. Evidence (read from the user's data, 2026-12-17)

- `scheme_holdings.market_cap_bucket` is NULL for all 4,521 rows; sector is populated (10 labels plus "Unspecified").
- The existing look-through (`portfolioLookthrough`, `GET /investments/analysis/lookthrough`) already computes sector weights, but it includes arbitrage funds, putting ~18.5% under "Unspecified".
- The existing allocation (`getAssetAllocation`, `GET /investments/allocation`) groups holdings by `investment_schemes.category` (equity / hybrid / debt / other) and ignores non-MF assets. It lives in the frozen-ish `domain/portfolio.ts` and is left untouched.
- Test copy figures: MF ₹52.96L = equity ₹41.88L, hybrid (3 arbitrage funds) ₹8.92L, debt ₹2.15L (1 fund); PPF ₹14.74L (computed); real estate ₹1.07 Cr and a manual cash asset ₹4.58L (valued 2026-06-30).
- Equity funds covered by a holdings snapshot: ₹38.70L of ₹41.88L (ABSL ELSS Tax Saver, ₹3.18L, has none and is not refreshable).
- Some funds have no stored sub-category; the Nifty 50 index funds are stored as "Large Cap".
- The HDFC statement rows carry a running `transactions.balance`; the latest is ₹6,78,843.54 on 2026-10-22 (from the 24-Oct statement). `transactions.account_id` is NULL for all rows; there is one bank statement series and one expense account row ("Bank / Savings Account"). `ExpenseTransactionRepo.balanceRange` already reads the last balance for a date window (top-level rows only, ordered by date then id).

## 4. The design

### 4.1 Universe and classification (what counts, and as what)

The mix covers **financial investments**: mutual funds + fixed-income assets + cash. Nothing else.

| Bucket | Source | Rule |
|---|---|---|
| Equity | MF holdings | scheme `category = equity` |
| Hybrid and arbitrage | MF holdings | scheme `category = hybrid` (today: 3 arbitrage funds) |
| Debt | MF holdings | scheme `category = debt` |
| Fixed income | generic assets | `asset_class` in `fd`, `ppf`, `epf`, `nps` (all valuation strategies) |
| Cash | latest bank balance | see §4.2 |
| Unclassified | MF holdings | category `other` or NULL with value > 0; shown only when non-zero |

Excluded entirely: `real_estate`, `gold`, the manual `cash` asset (replaced by the bank balance, so cash is never counted twice), and any other class.

### 4.2 Cash

- Value = the **most recent running balance** on imported bank statements, per expense account, summed. "Most recent" = last top-level row with a non-null balance by (transaction date, id), matching `balanceRange`.
- Shown with an **as-of date** ("balance as of 22 Oct 2026"). If older than 35 days, a warning: "Statement balance is N days old. Import a newer statement." (my call, 35 days)
- Cash appears only in the **All accounts** view. The bank statement is not linked to a person (`account_id` is NULL), so it cannot honestly be attributed to one chip. (my call)
- If there is no statement balance, no Cash slice is shown (no fallback to the manual cash asset). (my call)

### 4.3 The card

One card, header "Portfolio mix", a four-segment control, the active view below, and a footnote line. The selected tab is remembered per browser (localStorage, optional convenience; the page must work without it).

1. **Asset class** — donut + legend (value, percent). Total = sum of the buckets present. Legend order: Equity, Hybrid and arbitrage, Debt, Fixed income, Cash. Percents use largest-remainder rounding so the legend always sums to 100.
2. **Sector** — equity-category funds only (arbitrage excluded; footnote says why). Horizontal bars: top 8 sectors + "Other" (everything else incl. "Unspecified"). Subtitle shows coverage ("₹38.7L of ₹41.9L covered"); a warning line names funds without holdings and their value.
3. **Equity** — bars by **fund type**, value and percent, descending; click expands the funds in that type.
4. **Debt and fixed income** — two groups kept apart. *Debt funds*: bars by debt fund type, funds listed under each. *Fixed income*: one row per asset (FD, PPF, EPF, NPS) with value and a valuation badge (computed/manual); if none of a class exists, a quiet "Add" link to the existing add-investment flow.

Empty states: no funds → card shows "No investments yet" (the page already has this); a tab with nothing to show says so in one line (e.g. Debt funds: "No debt funds held").

### 4.4 Fund type (equity tab)

Per equity fund: **ELSS / Index (inferred from name) win over the stored sub-category**; otherwise the stored sub-category; otherwise inferred from the name (`inferSubCategory`); otherwise "Other equity". Labels: ELSS, Index, Large cap, Large and mid cap, Mid cap, Small cap, Flexi cap, Multi cap, Focused, Value and contra, Other equity. (my call on precedence, because the stored value calls Nifty 50 index funds "Large Cap".)

Note for the UI: ELSS is a tax wrapper rather than a style, so it can be the largest bar while holding funds of different caps. A short info line under the bars says this.

### 4.5 Debt fund type

Inferred from the fund name with ordered rules: overnight and liquid, ultra short, low duration, money market, short duration, banking and PSU, corporate bond, gilt, dynamic bond, credit risk, floater, otherwise "Other debt". Extends the name-rule approach of `inferSubCategory`; lives in the new module (not by editing the existing file).

## 5. Build shape (my calls)

- **New pure domain module** `packages/core/src/domain/investmentMix/` — `computePortfolioMix(input)`; no I/O, no Drizzle. Inputs: MF holdings (value, category, sub-category, name, schemeId, accountName), the look-through-ready `OwnedFund[]` for equity funds, generic assets, and bank balances.
- **New repo method** `ExpenseTransactionRepo.latestBalances(): { accountId: number | null; balance: number; asOf: string }[]` (SQL in the repo only).
- **New API endpoint** `GET /investments/mix?account=` returning the whole structure in §6, assembled in a small api service next to `investmentAnalysisService`. It does **not** reuse `buildOwnedFunds`: that function keeps only the first holding per scheme, so a fund held by two people would be undercounted under All accounts. The mix service sums `getHoldings` rows per scheme itself (see §10).
- **Web**: `PortfolioMix.tsx` in `features/investments/`, a `usePortfolioMix(account)` hook, placed between the KPI strip and the fund-data status line. All math stays server-side.
- `getAssetAllocation`, `portfolio.ts`, `returns.ts`, `xirr.ts`, `categorize.ts` are **not modified**.

## 6. Response shape (sketch for the builder)

`{ asOf, scope: { account | null }, totalInr, assetClass: [{ key, label, valueInr, pct }], cash: { valueInr, asOf, staleDays } | null, sector: { coveredInr, equityInr, coveragePct, uncovered: [{ schemeId, name, valueInr }], buckets: [{ key, valueInr, pct }] }, equity: { totalInr, buckets: [{ key, label, valueInr, pct, funds: [{ schemeId, name, valueInr }] }] }, debt: { funds: { totalInr, buckets: [...] }, fixedIncome: { totalInr, items: [{ assetId, class, name, valueInr, valuationStrategy }] } }, notes: string[] }`. Percent fields are unrounded; rounding is a UI concern.

## 7. Approaches considered

- **Layout:** (A) four cards in a grid — everything visible, ~460px tall; (B) one tabbed card — one view at a time, ~230px tall. **User chose B.**
- **Where the math lives:** (1) new pure core module + one endpoint **[chosen]**; (2) extend `getAssetAllocation` — rejected, it is in a frozen-ish file and ignores non-MF assets; (3) compute in the browser — rejected, the project keeps business logic out of the web app.
- **Sector source:** reuse `portfolioLookthrough` restricted to equity-category funds **[chosen]**, vs fetching new sector data — unnecessary.
- **Cash source:** latest statement balance **[user decision]**, vs the manual cash asset (stale) — rejected.

## 8. Constraints and gates (T1)

- Groww golden-master 6/6 unchanged; frozen files (`xirr`, `portfolio`, `returns`, `categorize`) diff-empty.
- Seam invariant: no Drizzle/driver imports in `core/domain`; SQL only in repositories.
- Money stays REAL; Node 22; test-first; fixtures synthetic and PII-free.
- Verified against the real data on a copy (percentages sum to 100, no bucket counted twice, total equals MF + fixed income + cash).

## 9. Decisions: theirs vs mine

**User decided:** T1; Fixed income = FD/PPF/EPF/NPS and Debt = debt mutual funds; equity split by fund type; single tabbed card (Option B); no real estate/gold mapping and no toggle; cash from the latest balance record.

**My calls (to review):** "Hybrid and arbitrage" as its own slice (the user has not weighed in on this one: alternatives are folding it into equity or debt); cash shown only under All accounts; no fallback to the manual cash asset; 35-day staleness warning; fund-type precedence in §4.4; sector view excludes arbitrage; tab memory in localStorage; "Unclassified" slice only when non-zero.

## 10. Settled in review (all my calls unless marked "project")

1. **Fixed income and the account chips (project):** the page already scopes non-MF assets by matching the chip name to the asset's account **label** (`accounts.label === chip`). The mix does the same. Under All accounts, every fixed-income asset counts.
2. **Same fund in two accounts:** the mix service sums `getHoldings` rows per `schemeId` (value across accounts and apps) and builds its equity/sector inputs from those sums. A test holds one scheme in two accounts and asserts the total, the sector and the equity bucket use the sum.
3. **Denominators, one per view:** Asset class = sum of the buckets present (including "Unclassified" when non-zero, and Cash); Sector = value of *covered* equity funds; Equity tab = equity-category value; Debt tab = each group's own total (debt funds, fixed income). Percent shown is always of that view's own denominator, stated in its subtitle.
4. **Sector weighting:** each fund's sector value = fund value × weight; the part of a snapshot below 100% (fund cash and unlisted) and the "Unspecified" label go to "Other". Coverage = covered fund value / equity value. Funds with no snapshot are excluded from sector and listed in the warning.
5. **Cash grouping:** `latestBalances()` groups by `account_id` with NULL as its own group, skips child rows (`parent_transaction_id` set) and rows without a balance, and the card sums the groups.
6. **Fund-type precedence:** the name rules of `inferSubCategory` run in their existing order (ELSS, arbitrage, index, then caps). ELSS and Index results win over the stored sub-category; for every other type the stored value wins, then the name rule, then "Other equity". The builder derives a unit-test table of expected labels from the real fund names on a DB copy before locking it.
7. **Hybrid funds are drillable from the Asset class tab:** the "Hybrid and arbitrage" legend row expands to list its funds with value and type. All hybrid funds (not only arbitrage) are excluded from the Sector, Equity and Debt tabs, with a footnote.
8. **"Unclassified" (category other or missing):** shown as its own legend row that expands to list the funds, so nothing is hidden. Gold or international fund-of-funds land here. The builder checks the real debt fund's name against the debt rules before locking their order.
9. **Which holdings count:** only holdings with units remaining (value > 0). A holding valued at cost because it has no AMFI code or NAV counts at that value and is named in a one-line note ("valued at cost"); it is not dropped.

## 11. Deferred

Market-cap view (needs a stock-to-cap source); debt credit quality and maturity; target allocation and rebalancing; mix history; MCP/agent tool; linking a bank account to a person; real estate and gold.
