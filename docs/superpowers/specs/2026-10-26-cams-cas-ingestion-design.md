# CAMS CAS ingestion — design

**Date:** 2026-10-26 · **Tier:** T1 (new investment parser = core financial logic; feeds XIRR/portfolio) · **Status:** draft for review, uncommitted

## 1. Intent

Mutual-fund data currently enters the app through two Groww uploads per account
(holdings + transactions). Replace both with **one CAMS/KFintech Consolidated
Account Statement (CAS) PDF per person**. A CAS lists every folio's complete
transaction history, folio-by-folio, in one file, regardless of which app or
platform the user bought through.

Why: one document instead of two, it is the registrar's own record (so it is a
better source of truth than an app export), and it covers every platform.

## 2. Goals / non-goals / anti-goals

**Goals**
- One upload per person produces correct purchases, SIPs, redemptions and
  segregated-portfolio events for that account, from inception.
- Portfolio value, invested amount and XIRR for the account come out matching the
  CAS's own closing balances and cost values.
- Re-uploading the same or a newer CAS is safe (idempotent, no duplicates).
- Works for the family model already in the app: one *account label* per person
  (e.g. Vaibhav, Shashi).

**Non-goals**
- Not an LLM parser (see §5). No credit-card-style "send the PDF to a model".
- Holdings-only import: not needed. The portfolio math is transactions-only and
  already ignores the holdings table for calculations.
- Stocks, demat equity, NPS/EPF statements. CAS can contain more than MFs; v1 is
  mutual funds only and fails loudly on anything else it can't classify.
- No new UI for browsing import history beyond what exists.

**Anti-goals (a failure even if it "works")**
- Silently importing partial or wrong data. Any row or folio we can't reconcile
  fails the whole import with a precise message.
- Persisting the PDF, the password, or the PAN in clear.
- Changing XIRR/portfolio/returns math or the Groww golden-master.

## 3. Evidence (three real statements examined, 2026-10-26)

All structural facts below were observed in the user's own files, locally; no
content left the machine.

- `CAMSCASWS … Version:V3.5`, password-protected, **text-extractable** with the
  repo's existing `pdfjs-dist` path (`api/src/lib/pdfText.ts`).
- Layout per scheme block: AMC heading → scheme title line (wraps, contains
  `ISIN : INF…`, plan, `Demat/Non-Demat`, advisor ARN) → `Registrar` → `Folio No`
  → holder → `Opening Unit Balance` → transaction rows → `NAV on …` /
  `Market Value on …` → load text → `Closing Unit Balance … Total Cost Value …`.
- Transaction row: `date  amount  price(NAV)  units  description  unitBalanceAfter`.
  Outflows/reversals are parenthesised: `(125,000.00)  49.48  (2,526.299)`.
- Header `PORTFOLIO SUMMARY` lists cost and market value per AMC (a second oracle).
- Statement **omits zero-balance folios unless requested**. Requesting "with zero
  balance folios" (done for the 2nd person) returns fully-redeemed funds with
  `Closing Unit Balance: 0.000`. Without them, history of exited funds is lost and
  all-time XIRR would change.
- Same ISIN can appear in two blocks of one person (Demat + Non-Demat folio).
  Same fund appears under different names across Groww and CAS.
- Row kinds seen: Purchase, SIP variants (`Systematic Investment`, `Sys. Investment`,
  `Purchase - Systematic-BSE - Instalment No - n`), `Redemption …` (several
  suffixes: bank, TDS, STT, NEFT), `Systematic Investment Rejection`,
  `Purchase … (Reversal …)`, `Creation of units - Segregated Portfolio`,
  `Payment - Units Extinguished`. Noise rows (no money movement): `*** Stamp Duty
  ***` (₹0.25; purchase row is already net), `*** STT Paid ***`, address/nominee/
  KYC/DOB change lines, `***Cancelled***`, refund-hold lines.

## 4. How it fits the existing system

Reuse, don't rebuild:
- `importInvestmentTransactions` already does *delete by account+range → insert
  history → insert rows* inside one transaction. The CAS parser emits the same
  `ParsedTransactionData` shape so the orchestrator stays almost unchanged.
- `extractPdfText(buffer, password)` already exists, with typed password errors.
- XIRR, portfolio, returns, NAV: **untouched**.

Pipeline: `POST /imports/investments/cas` (multipart: `file`, `password`,
`accountName`) → api extracts text (pdfjs) → **core `parseCasText(text)`** (pure,
no PDF dependency, unit-testable on text fixtures) → core reconciles → resolve
schemes → orchestrator replaces the account's rows for the statement period.

## 5. Decisions

**D1. Deterministic parser, no LLM.** Fixed registrar template; money-critical
(feeds XIRR); contains PAN/address/holdings we should not send to a provider; zero
per-upload cost; testable to the paisa. (User asked this directly; settled.)

**D2. Reconciliation is part of parsing and fails loudly.** Per row:
`unitBalance_i = unitBalance_{i-1} + units_i`. Per folio: derived closing balance
= stated `Closing Unit Balance`, derived cost = stated `Total Cost Value`
(tolerances: units ±0.001, cost ±₹1). Statement level: per-AMC **cost** totals vs
`PORTFOLIO SUMMARY` are asserted; market values depend on a statement-date NAV we
do not recompute, so they are informational only. All reconciliation failures are
collected and returned together (capped at 20), not just the first. Any mismatch, or any row that matches
no known pattern, aborts the import and names folio + row + reason. No partial
import. (Unknown row kinds must be added deliberately, never skipped.)

**D3. Row classification** (to `PURCHASE | REDEMPTION | SWITCH_IN | SWITCH_OUT |
DIVIDEND`, the existing enum; no schema change):
- Positive amount, units>0 → `PURCHASE` (all SIP/Instalment variants included).
- Negative amount/units with `Redemption` → `REDEMPTION` (amount stored positive,
  units stored positive, matching how Groww rows are stored today).
- Negative rows labelled `Reversal` or `Rejection` **cancel the matching earlier
  purchase** (same folio, equal amount and units): both are dropped from the
  imported set so they never appear as a sale. A reversal matches the **latest earlier unmatched** purchase in the same folio with
  equal amount and units (deterministic, so identical SIPs cancel in order);
  reversal with no match → hard error. (The unit-balance check still runs on the raw rows.)
- `Creation of units - Segregated Portfolio` → cost-basis-zero inflow
  (`PURCHASE` with amount 0); `Payment - Units Extinguished` → `REDEMPTION` of the
  paid-out amount. **Builder to confirm the exact amounts/NAV on real rows during
  the first plan task (§8) before locking.**
- Switch rows and dividend rows were not present in the samples: implement
  recognised patterns only if a real sample is available; otherwise hard-error with
  "unsupported row kind", never guess.

**D4. Scheme identity: ISIN first.** CAS names differ from Groww names, so name
matching would duplicate schemes. Resolution order: (1) existing scheme with the
same ISIN; (2) ISIN → AMFI code via AMFI's NAV list (already fetched elsewhere in
the repo; injectable, offline in tests) then existing scheme by AMFI code — this
**reuses existing scheme ids**, preserving fund-data, universe and review data
keyed by `scheme_id`; (3) existing scheme by normalised name; (4) create, storing
ISIN and AMFI code if known. Funds with no AMFI mapping (wound-up funds,
segregated portfolios) are created with null AMFI code, as the debt funds are
today. **If the AMFI list cannot be fetched
and any ISIN is not already known to an existing scheme, the import fails with a
retry message** (never falls through to name matching, which could duplicate
schemes); once the list is loaded, ISINs absent from it create a scheme with a
null AMFI code. Name matching (step 3) uses the existing normaliser; schemes whose
names changed (e.g. renamed funds) simply create a new scheme and the old one is
left with zero transactions, which the transactions-only portfolio ignores.
Parsed ISINs are validated (12 chars, `INF…`) after whitespace
normalisation (the PDF renders them as `INF 209 K 01108`).

**D5. Account model.** User supplies `accountName` at upload (as with Groww).
`investmentApp` for CAS rows is the constant **`CAS`** (it is registrar-level, not
a platform). **My call, flag for review:** because a CAS is consolidated across all
platforms for that PAN, an import replaces *all* of that account's investment
transactions dated **on or before the statement end date**, **regardless of their
previous `investmentApp`** (this is how old Groww rows get superseded, with no
manual cleanup). There is no lower bound because the statement must start at
inception (D6). Rows dated after the statement end are left alone. The response
reports how many rows of other apps were replaced. New repo method:
`deleteByAccountUpToDate(accountName, endDate)`. **Needs the owner's explicit
OK (see review note).**

**D6. Replace within statement period, from inception only.** Delete the account's
rows up to the statement end (D5) and insert the new ones, in one SQLite
transaction (existing pattern) → re-upload is idempotent and a newer overlapping
file refreshes the overlap. **My call:** the check is per folio: if any folio's stated
`Opening Unit Balance` is non-zero the CAS does not start at inception, and transactions-only
math would be wrong, so the import is rejected with "request a statement from
inception". The upload dialog tells the user to tick "include zero-balance
folios" and request the full period.

**D7. PAN / privacy.** Hold-name and PAN are read only for the sanity check.
**My call:** store only a keyed one-way hash of the PAN (HMAC-SHA256 with the
existing `MYFINANCE_SECRET_KEY`, in `investment_import_history.holder_pan`, new
rows only; an unkeyed hash of a 10-character PAN would be trivially reversible) so
a later upload whose PAN differs from the account's previous CAS PAN is rejected
(HTTP 409) unless the form sends `confirmPanChange=true` (the modal shows a
confirm step). If the key is not configured the guard is skipped with a visible
warning. Names, address, email, mobile and the PDF are never
stored or logged; the password is a request-scoped argument only (same rule as the
credit-card flow). Logs must not contain statement text.

**D8. Groww removal (user decision: replace outright).** **My call: unlink, don't delete.**
Remove the Groww holdings and transactions upload paths from the UI, the routes
and the parser registry so they can no longer be used. Leave the core modules
(`importHoldings`, Groww parsers), the `investment_holdings` archive table and
anything that reads them in place; they stop being fed. Deleting that code is a
separate follow-up once CAS has been live-validated. Keep the Groww golden-master
fixture and test untouched. Existing Groww-derived
rows in `demo.db` are superseded on first CAS import per D5; no destructive
migration is run.

## 6. Components (where things land)

- `packages/core/src/import/casParser.ts` — `parseCasText(text) → ParsedCas`
  (statement period, holder, folios[{amc, isin, schemeTitle, folio, opening,
  closing, totalCost, rows[]}], summary totals). Pure; no I/O.
- `packages/core/src/import/casReconcile.ts` — D2 checks, D3 classification →
  `ParsedTransactionData` (+ isin per row).
- `ParsedMutualFundTransaction` gains optional `isin`; scheme resolution (D4) in
  the orchestrator via new `SchemeRepo.findByIsin` and an injected `isinToAmfi`.
- `InvestmentTxRepo.deleteByAccountDateRange` (all apps) for D5.
- `packages/api` route `POST /imports/investments/cas`; maps typed errors to 400
  (wrong/missing password, parse/reconcile failure with detail, PAN mismatch).
- `apps/web` Import modal: CAS option with password field and the guidance text;
  Groww options removed.
- MCP/agent tools that read investments are unaffected (same tables).

## 7. Testing and gates (T1)

- **Fixtures:** PII-free synthetic text fixtures reproducing the real layout,
  including every row kind in §3, two-folio same-ISIN, zero-balance folio, wrapped
  title lines, and corrupt variants (bad balance, unknown row, reversal without
  purchase). No real statement is committed.
- **TDD** on parser, classification, reconciliation, scheme resolution, replace
  semantics, idempotent re-import, PAN hash mismatch.
- **Oracle:** CAS closing balances/cost/`PORTFOLIO SUMMARY` are the in-document
  oracle (D2). **Live acceptance (manual, user's real files, not committed):**
  derived units/cost per folio equal the CAS; portfolio value and XIRR per account
  are compared with the current Groww-derived numbers; differences must be
  explainable (e.g. exited funds only present with zero-balance folios).
- **Gates:** Groww golden-master 6/6 unchanged; XIRR/portfolio/returns/categorize
  files diff-empty; seam invariant (no drizzle/driver import in `core/domain`,
  `core/import`); full suite + `tsc --build` at baseline.

## 8. Left to the builder

- First plan task: a small probe over the user-supplied real statements to
  confirm exact amounts/NAV on segregated-portfolio, extinguishment and redemption
  rows and the line-wrapping cases, before locking D3.
- Exact regexes, tolerance handling, error-message wording.
- Whether the AMFI list needed for `isinToAmfi` is cached (reuse existing loader).
- Branch name suggestion: `feat/cams-cas-ingestion` off `main`.

## 9. Deferred

KFintech-only or other-registrar layouts not seen; NPS/EPF/stock sections of CAS;
switch and dividend rows (implement when a real sample exists); an
"include-zero-balance" auto-detect warning beyond the opening-balance rule.
