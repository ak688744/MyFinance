# CAMS CAS ingestion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the two Groww investment uploads with one CAMS/KFintech CAS PDF upload per person that reconciles to the paisa and replaces that account's investment transactions.

**Architecture:** A pure core parser (`parseCasText`) turns extracted PDF text into folios and rows; classification and reconciliation turn those into `ParsedCasImport`; a new core orchestrator `importCas` resolves schemes ISIN-first and replaces the account's rows in one transaction; one new API route extracts PDF text (existing `extractPdfText`) and calls it; the web import modal gets a CAS option. XIRR/portfolio/returns code is untouched.

**Tech Stack:** TypeScript, Vitest, Drizzle/better-sqlite3 (repos only), Fastify, `pdfjs-dist` (api only, already installed), React.

**Spec:** `docs/superpowers/specs/2026-10-26-cams-cas-ingestion-design.md` (approved). Read it first; section/decision numbers (D1–D8) below refer to it.

## Global Constraints

- **NO git commits, no pushes, no branch changes.** The user commits manually when the whole feature is done. There are deliberately no commit steps in this plan. Work only inside `/Users/vkhandelwal/Documents/MyFinance/.claude/worktrees/cams-cas-ingestion`.
- Node 22 (`source ~/.nvm/nvm.sh && nvm use 22`). **Never run `pnpm install`** (it crashes). Build/test with `node_modules/.bin/{tsc,vitest}` inside each package; typecheck with `tsc --build` in graph order core → agents → api/mcp/agent-harness → web. Code runs via `tsx`; never compile to JS. If a new dependency seems needed, stop and ask.
- Seam invariant: no `drizzle`/`better-sqlite3` imports in `packages/core/src/domain/**` or `packages/core/src/import/**`; core has no PDF dependency (only `api` touches `pdfjs-dist`).
- Money/units are plain `number` (REAL). Reconciliation tolerances: units ±0.001, cost ±₹1.
- **Frozen, must show an empty diff vs `origin/main`:** `core/src/domain/{xirr,portfolio,returns,categorize}.ts`. Groww golden-master (`core/test/golden/groww.golden.test.ts`, `growwGolden.json`) must stay 6/6.
- Fixtures are **synthetic and PII-free** (no real names, PAN, email, address, phone, folio numbers). Real statements stay in `~/Downloads` and are never copied into the repo. **The PDF password is never written to any file, test, log, or command history in the repo**; for the live probe the user supplies it at run time through an env var.
- A PAN, name, address or statement text must never be logged or stored; the PAN may be kept only as the keyed hash (D7).
- Every reconciliation/parse failure aborts the whole import with no DB writes.

## Rulings from the Task 1 probe (binding; see `packages/core/test/fixtures/cas/README.md`)

- **Stamp duty is part of purchase cost.** Folio `Total Cost Value` = FIFO remaining cost where each purchase costs its row amount **plus** the `*** Stamp Duty ***` row that follows it (e.g. 4,999.75 + 0.25 = 5,000.00). The imported `amount` for a PURCHASE is therefore the **gross** figure (row amount + its stamp-duty row, same date, same folio) = the real bank outflow; `units` and `nav` stay as stated. Reconciliation (Task 4) uses gross amounts.
- **Parser input is line-grouped text.** `extractPdfText` joins a page into one long line, so the API gets a new `extractPdfLines` (Task 8) that groups text items by Y coordinate into lines. The parser and all fixtures use the line-grouped form. Rows can wrap (balance alone on the next line); the ISIN is irregularly spaced and may sit on its own line; segregated-creation rows have no amount or NAV (`date units description balance`); units-extinguished is an ordinary parenthesised outflow row. No switch or dividend rows exist in the real files, so those stay hard errors.

## Review Focus

Most likely first; each has a test in the owning task:
1. Same person, same ISIN in two folios (Demat + Non-Demat) → one scheme, both folios' rows imported, units add (Task 4, 7).
2. Two identical same-day SIP rows in one file are both imported, never deduped (Task 3, 7).
3. Re-uploading the same file is idempotent; old rows of another `investmentApp` are replaced; rows dated after the statement end survive (Task 7, 8).
4. Wrong, missing password, corrupt PDF, or a non-CAS PDF → 400 with a clear message and zero DB writes; unknown row kind and non-zero opening balance are rejected (Tasks 2, 4, 8).
5. A zero-balance folio (all history, closing 0.000) and a wrapped, space-separated ISIN title line parse correctly (Task 2).
6. AMFI list unreachable with an unknown ISIN → clean retry error, no partial import (Task 7, 8).

---

### Task 1: Probe real statements; create synthetic fixtures

**Files:**
- Create: `packages/core/test/fixtures/cas/README.md` (findings only, no PII), `cas-single.txt`, `cas-two-folios-same-isin.txt`, `cas-zero-balance-and-segregated.txt`, `cas-redemption-reversal.txt`, plus corrupt variants `cas-bad-balance.txt`, `cas-unknown-row.txt`, `cas-nonzero-opening.txt`
- Create: `packages/core/test/unit/casFixtures.pii.test.ts`
- Scratch (not in repo): any probe script lives in the session scratchpad, never in the repo.

**Interfaces:**
- Produces: text fixtures in the exact layout `pdfjs` yields (use the extraction approach in `packages/api/src/lib/pdfText.ts`): header (`CAMSCASWS-… Version`, `Consolidated Account Statement`, period line `DD-Mon-YYYY To DD-Mon-YYYY`), `PORTFOLIO SUMMARY` block, then per-scheme blocks as in spec §3.

- [ ] **Step 1:** With the user-supplied files in `~/Downloads/CAS_*.pdf` and the password in env var `CAS_PDF_PW` (ask the user to export it in their own terminal if not set; do not echo it), run a scratchpad script that extracts text with `extractPdfText` and prints **only** masked structure (replace PAN/email/long digit runs). Confirm and write into `README.md`, as findings: exact row shape for `Creation of units - Segregated Portfolio` and `Payment - Units Extinguished` (amount, NAV, units, sign, balance), redemption rows, reversal/rejection rows, how a wrapped title line and the spaced ISIN (`INF 209 K 01108`) appear, and any row kind not in spec §3. **If anything contradicts spec D3, stop and report to the user before continuing.**
- [ ] **Step 2:** Hand-write the synthetic fixtures above with invented funds/ISINs (valid `INF` + 9 chars shape) and arithmetic that reconciles (running balance, closing units, `Total Cost Value`, `PORTFOLIO SUMMARY` per-AMC cost). Corrupt variants break exactly one thing each.
- [ ] **Step 3:** Write `casFixtures.pii.test.ts`: every file in `test/fixtures/cas/` contains no match for `[A-Z]{5}[0-9]{4}[A-Z]`, no `@`, no 10-digit run, and no occurrence of the string `Downloads`. Run `node_modules/.bin/vitest run test/unit/casFixtures.pii.test.ts` in `packages/core`; expect PASS.

### Task 2: CAS text parser

**Files:**
- Create: `packages/core/src/import/casParser.ts`
- Test: `packages/core/test/unit/casParser.test.ts`
- Modify: `packages/core/src/index.ts` (export)

**Interfaces:**
- Produces:
  ```ts
  export type CasRow = { line: number; date: string /*YYYY-MM-DD*/; amount: number | null; nav: number | null; units: number | null; description: string; unitBalance: number | null };
  export type CasFolio = { amc: string; schemeTitle: string; isin: string /*no spaces*/; folio: string; demat: boolean; openingUnits: number; closingUnits: number; totalCost: number; rows: CasRow[] };
  export type ParsedCas = { periodStart: string; periodEnd: string; holderPan: string | null; amcSummary: { amc: string; cost: number; market: number }[]; folios: CasFolio[] };
  export class CasParseError extends Error { issues: string[] }
  export function parseCasText(text: string): ParsedCas;
  ```
  Parentheses mean negative; commas stripped; `DD-Mon-YYYY` → ISO. Noise lines (stamp duty, STT paid, KRA/address/nominee/KYC/DOB/refund/cancelled markers) are kept as rows with `units === null` so classification decides, not the tokenizer.

- [ ] **Step 1:** Tests (against fixtures): `cas-single` yields 1 folio with ISIN without spaces, correct period, opening 0, closing/cost equal to stated, row count; `cas-two-folios-same-isin` yields 2 folios with the same `isin`, one `demat: true`; `cas-zero-balance-and-segregated` yields a folio with `closingUnits === 0`; wrapped title line is joined; text with no `Consolidated Account Statement` header throws `CasParseError`; a block missing `Closing Unit Balance` throws with the folio named. Run → FAIL.
- [ ] **Step 2:** Implement `parseCasText` as a line-oriented state machine (AMC heading → scheme block start at a line containing `ISIN` → rows until `Closing Unit Balance`). Run → PASS. Export from `index.ts`.

### Task 3: Row classification

**Files:**
- Create: `packages/core/src/import/casClassify.ts`
- Test: `packages/core/test/unit/casClassify.test.ts`

**Interfaces:**
- Consumes: `CasFolio`, `CasRow` (Task 2).
- Produces:
  ```ts
  export type CasTx = { isin: string; folio: string; schemeTitle: string; transactionType: 'PURCHASE'|'REDEMPTION'; units: number; nav: number; amount: number; transactionDate: string };
  export function classifyCasFolio(folio: CasFolio): { transactions: CasTx[]; issues: string[] };
  ```
  Rules per spec D3 and the Task 1 rulings (PURCHASE amount is gross: row amount plus its same-date stamp-duty row). Units/amount stored positive. Reversal/Rejection rows cancel the latest earlier unmatched purchase in the folio with equal amount and units (both dropped); no match → issue. Segregated creation → `PURCHASE` with `amount` 0 (confirm against Task 1 README); units extinguished → `REDEMPTION`. Noise rows (`units === null` and known markers) are ignored; **any other unrecognised description → issue** (never skipped).

- [ ] **Step 1:** Tests: SIP variants (`Systematic Investment`, `Sys. Investment`, `Purchase - Systematic-BSE - Instalment No - 7`) → PURCHASE; redemption variants (bank, TDS/STT, NEFT) → REDEMPTION with positive amount/units; reversal drops its purchase and itself; **two identical same-day purchases both survive**; reversal without purchase → issue; segregated creation/extinguish per README; unknown description → issue naming folio+line. Run → FAIL.
- [ ] **Step 2:** Implement `classifyCasFolio`. Run → PASS.

### Task 4: Reconciliation and `buildCasImport`

**Files:**
- Create: `packages/core/src/import/casReconcile.ts`
- Test: `packages/core/test/unit/casReconcile.test.ts`
- Modify: `packages/core/src/index.ts`

**Interfaces:**
- Consumes: `parseCasText`, `classifyCasFolio`.
- Produces:
  ```ts
  export type ParsedCasImport = { periodStart: string; periodEnd: string; holderPan: string | null; transactions: CasTx[] };
  export class CasImportError extends Error { issues: string[] }   // issues capped at 20
  export function buildCasImport(text: string): ParsedCasImport;
  ```
  Checks (spec D2/D6), all collected before throwing: per-row `unitBalance_i = unitBalance_{i-1} + units_i` (start at stated opening; raw rows including reversed pairs), derived closing vs stated, derived remaining cost vs stated `Total Cost Value` (for folios with redemptions this is the cost of the units still held, so derive it by FIFO lot consumption — reuse the FIFO helper in `core/src/domain/performance/lots.ts` if its signature fits; the Task 1 probe must confirm on the real Shashi file that CAMS' figure equals FIFO remaining cost; if it does not, stop and report instead of picking another basis), per-AMC cost vs `amcSummary` cost (market value not asserted), any folio with non-zero `openingUnits` → issue "request a statement from inception".

- [ ] **Step 1:** Tests: every good fixture builds with the expected transaction count; `cas-bad-balance` throws `CasImportError` whose issues name the folio and row; `cas-unknown-row` and `cas-nonzero-opening` throw with the specific message; >20 injected issues are truncated to 20; two-folios-same-isin returns transactions from both folios. Run → FAIL.
- [ ] **Step 2:** Implement `buildCasImport`. Run → PASS; also run the whole `core` suite to confirm no regressions.

### Task 5: ISIN → AMFI index

**Files:**
- Modify: `packages/core/src/domain/performance/amfiNavList.ts` (add `isinGrowth: string | null`, `isinReinvest: string | null` to `AmfiNavRow`, populated from fields 1 and 2 of the 8-field lines, null otherwise); update existing `performance.amfiNavList.test.ts` expectations accordingly.
- Test: `packages/core/test/unit/performance.amfiNavList.test.ts` (extend)

**Interfaces:**
- Produces: `export function buildIsinIndex(rows: AmfiNavRow[]): Map<string, string>` (both ISINs → `amfiCode`, ignoring `-`/empty).

- [ ] **Step 1:** Tests: a sample NAVAll fragment yields rows with ISINs; `buildIsinIndex` maps both growth and reinvest ISINs; lines with `-` ISINs are skipped. Run → FAIL.
- [ ] **Step 2:** Implement; run the full `core` suite (the universe and performance tests must still pass) → PASS.

### Task 6: Repository additions

**Files:**
- Modify: `packages/core/src/repositories/types.ts`, `schemeRepo.ts`, `investmentTxRepo.ts`, `importHistoryRepo.ts`
- Test: `packages/core/test/repositories/casRepos.test.ts` (use the same in-memory DB helper as sibling repo tests)

**Interfaces:**
- Produces:
  ```ts
  SchemeRepo.findByIsin(isin: string): Scheme | null;
  SchemeRepo.setIsin(schemeId: number, isin: string): void;
  SchemeRepo.createScheme(p: { schemeName: string; isin?: string; amfiCode?: string; amcName?: string; category?: 'equity'|'debt'|'hybrid'|'other' }): number;
  InvestmentTxRepo.deleteByAccountUpToDate(account: string, endDate: string): { deleted: number; byApp: Record<string, number> };
  ImportHistoryRepo.latestCasPanHash(account: string): string | null;   // newest investment_import_history row for account with investment_app = 'CAS', else null
  ```

- [ ] **Step 1:** Tests: `findByIsin` hit/miss; `setIsin` then find; `createScheme` stores isin and amfi; `deleteByAccountUpToDate` removes only that account's rows with `transaction_date <= endDate` across apps, keeps later rows and other accounts, and reports `byApp` counts; `latestCasPanHash` returns the newest CAS row's hash and ignores other apps. Run → FAIL.
- [ ] **Step 2:** Implement in repos (all SQL stays in repos). Run → PASS. Update any hand-written fake repos in existing tests that implement these interfaces (compile errors guide you).

### Task 7: `importCas` orchestrator

**Files:**
- Create: `packages/core/src/import/importCas.ts`
- Test: `packages/core/test/integration/importCas.test.ts` (real in-memory DB + repos, like other integration tests)
- Modify: `packages/core/src/index.ts`

**Interfaces:**
- Consumes: `ParsedCasImport`, repos from Task 6, `buildIsinIndex` result.
- Produces:
  ```ts
  export type ImportCasDeps = { schemeRepo: SchemeRepo; txRepo: InvestmentTxRepo; importHistoryRepo: ImportHistoryRepo; runInTransaction: <T>(fn: () => T) => T; loadIsinIndex: () => Promise<Map<string, string>>; panHash: ((pan: string) => string) | null };
  export type ImportCasResult = { importedCount: number; deletedCount: number; replacedOtherApps: Record<string, number>; importHistoryId: number; schemesCreated: string[]; panGuard: 'checked' | 'skipped' };
  export class CasServiceError extends Error { statusCode: number }   // 409 PAN mismatch, 502 AMFI unreachable
  export async function importCas(deps: ImportCasDeps, params: { accountName: string; data: ParsedCasImport; fileName?: string; confirmPanChange?: boolean }): Promise<ImportCasResult>;
  ```
  Order: PAN guard (D7) → resolve every ISIN to a scheme id **before** opening the DB transaction (D4: ISIN, then AMFI index → `getByAmfiCode`, then `findSchemeByName`, then `createScheme`; backfill `isin`/`amfiCode` on reused schemes; index load failure with any unresolved ISIN → `CasServiceError` 502) → inside one `runInTransaction`: `deleteByAccountUpToDate(accountName, periodEnd)`, `createInvestmentImport({ importType: 'transactions', investmentApp: 'CAS', holderPan: hash })`, insert every tx with `investmentApp: 'CAS'`.

- [ ] **Step 1:** Tests: first import creates schemes (ISIN stored, null AMFI when absent from index) and inserts N rows; **re-import of the same data yields identical row count and no duplicates**; pre-existing rows for the account with `investmentApp: 'Groww'` dated ≤ end are replaced and counted in `replacedOtherApps`; a row dated after `periodEnd` survives; an existing scheme found by AMFI code is reused (same id) and gets its ISIN backfilled; two folios with one ISIN → one scheme; two identical same-day rows both inserted; PAN mismatch → 409 unless `confirmPanChange`; `loadIsinIndex` rejecting while an ISIN is unknown → 502 and **no rows written**; `panHash: null` → `panGuard: 'skipped'`. Run → FAIL.
- [ ] **Step 2:** Implement. Run → PASS, then the full `core` suite and `tsc --build` (core).

### Task 8: API route

**Files:**
- Modify: `packages/api/src/lib/pdfText.ts` (add `export async function extractPdfLines(buffer: ArrayBuffer, password?: string): Promise<string>` — same password handling as `extractPdfText`, but items grouped by rounded Y into newline-separated lines per page, pages separated by a `=====PAGE n=====` line, matching the fixtures; leave `extractPdfText` unchanged for the credit-card flow; test in `packages/api/test/pdfText.test.ts` using the existing `makePdf` helper with a multi-line PDF)
- Create: `packages/api/src/lib/panHash.ts` (`makePanHasher(): ((pan: string) => string) | null` — HMAC-SHA256 with `MYFINANCE_SECRET_KEY` following the key-handling convention of `core/src/db/crypto.ts`; `null` when unset)
- Modify: `packages/api/src/routes/imports.ts` (new `POST /imports/investments/cas`), `packages/api/src/server.ts` (opts: `isinIndexLoader?: () => Promise<Map<string,string>>`, default `fetchAmfiNavList` + `parseAmfiNavList` + `buildIsinIndex`)
- Test: `packages/api/test/imports.cas.test.ts`

**Interfaces:**
- Consumes: `extractPdfLines` (new, wraps the same password errors as `extractPdfText`), `extractPdfText` is not used here (existing, with `PdfPasswordRequiredError`/`PdfPasswordIncorrectError`), `buildCasImport`, `importCas`.
- Produces: multipart fields `file`, `password`, `accountName` (required), `confirmPanChange` (optional). 200 `{data: ImportCasResult}`; 400 missing file/field, wrong/missing password, `CasParseError`/`CasImportError` (body `{error:{message, issues[]}}`), 409 PAN mismatch, 502 AMFI unreachable. Also calls `accountRepo.ensureAccount({domain:'investment', institution:'CAS', label: accountName})` as the Groww route does. Logs only counts and account label, never text or password.

- [ ] **Step 1:** Tests using the existing synthetic-PDF helpers (`packages/api/test/fixtures/makePdf.ts`, incl. `makeEncryptedPdf`) to turn a core fixture's text into a PDF: success; re-upload idempotent; wrong password → 400; missing password → 400; corrupt buffer → 400; PDF that is not a CAS → 400; unknown-row/non-zero-opening fixtures → 400 with `issues`; PAN mismatch → 409 then success with `confirmPanChange=true`; stubbed `isinIndexLoader` that rejects → 502 and `GET /investments/holdings` unchanged. Run → FAIL.
- [ ] **Step 2:** Implement. Run `packages/api` suite → PASS; `tsc --build`.

### Task 9: Unlink the Groww upload paths

**Files:**
- Modify: `packages/api/src/routes/imports.ts` (remove `POST /imports/investments/holdings` and `/transactions`), `packages/api/src/import/registry.ts` (remove the `groww` entry and Groww-only kinds), `packages/api/test/imports.test.ts`, `registry.test.ts`, `imports.accounts.test.ts`, `investments-reads.test.ts` and any other test that seeds investments through the removed endpoints.
- Leave untouched: `packages/core` Groww parsers, `importHoldings`, `investment_holdings`, golden-master files.

**Interfaces:**
- Consumes: Task 8 route and core repos. Produces: tests that seed investment data through repo inserts or the CAS route instead.

- [ ] **Step 1:** `grep` for callers of the two removed endpoints and `groww` registry keys (`packages/api/test`, `apps/web/src`, `docs/manual_testing`); list them in your report.
- [ ] **Step 2:** Remove the endpoints/registry entries; rewrite dependent tests to seed via repos (`txRepo.insert`, `schemeRepo.createScheme`) or the CAS route; add a registry/route test asserting the removed paths now return 404/400.
- [ ] **Step 3:** Run `packages/api` and `packages/core` suites (golden 6/6) → PASS.

### Task 10: Web import modal

**Files:**
- Modify: `apps/web/src/features/imports/ImportModal.tsx`, `apps/web/src/lib/hooks.ts` (reuse `useImportFile`; no new hook unless needed)
- Test: `apps/web/test/ImportModal.test.tsx` (follow the style of existing web tests)

**Interfaces:**
- Consumes: Task 8 route. Produces: import type `Investments (CAMS CAS PDF)` replacing the two Groww options; fields: file, password (type=password, never kept after submit), account name; guidance text "Request the CAS from CAMS for the full period (since inception) and tick *include zero-balance folios*"; on 409 shows a confirm step that resubmits with `confirmPanChange=true`; shows up to 20 `issues` as a list when the API returns them. The Expense option keeps its existing behaviour.

- [ ] **Step 1:** Tests: CAS option renders password and account fields and the guidance; Groww options are gone; submit posts `file`, `password`, `accountName` to `/imports/investments/cas`; a mocked 400 with issues renders each issue; a 409 shows the confirm step and resubmits with `confirmPanChange=true`; password input is cleared after a successful submit. Run → FAIL.
- [ ] **Step 2:** Implement. Run `apps/web` suite → PASS; `tsc --build` (web).

### Task 11: Gates, live acceptance, docs

**Files:**
- Modify: `docs/manual_testing/MANUAL_TEST_PLAN.md` (CAS section), `docs/superpowers/MASTER_PLAN.md` (§4 note + §8 entry; mark Groww upload paths unlinked, code deletion deferred)

- [ ] **Step 1:** Run all gates: `core`, `agents`, `api`, `mcp`, `agent-harness`, `web` suites green; Groww golden 6/6; `git diff origin/main -- packages/core/src/domain/{xirr,portfolio,returns,categorize}.ts` empty; `grep -rE "drizzle|better-sqlite3" packages/core/src/import packages/core/src/domain` shows only comments; `tsc --build` at baseline (known errors: `migrate.ts` URL type, `useAgentChat.test.ts`, `threadHistory.test.ts:32` — no new ones).
- [ ] **Step 2:** Live acceptance on a **copy** of `demo.db` (never the real one): start the API with the copy, upload the three real PDFs for their accounts via the modal or curl (password from the user's env var), then report per account: per-folio derived vs stated units and cost, portfolio value and XIRR vs the pre-import Groww-derived values, rows replaced per app. Differences must be explainable; unexplained differences go to the user, not "fixed" silently.
- [ ] **Step 3:** Update the manual test plan and `MASTER_PLAN.md`. Stop; report to the user that nothing is committed.
