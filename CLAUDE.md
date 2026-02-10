# CLAUDE.md

## Commands

```bash
npm run dev          # Start Next.js dev server at localhost:3000
npm run build        # Production build
npm run lint         # ESLint
npm run test         # Run all tests (vitest) — 118 tests across 7 files
npm run test:watch   # Vitest in watch mode
npm run test -- __tests__/engine/fifo-v2.test.ts    # Single test file
npm run test -- -t "partial sell"                    # Tests matching pattern
```

## Architecture

**DK CryptoSkat** — Danish crypto tax calculator. Next.js 16 (App Router), TypeScript, Tailwind CSS v4, shadcn/ui, Zustand. Prisma schema defined (SQLite) but not yet connected.

### Data Flow

```
CSV Upload → Auto-detect exchange → Parse to Transaction[]
  → Validate (validator.ts) → Match transfers (transfer-matcher.ts)
  → FIFO Engine (fifo.ts or fifo-v2.ts) → Tax Summary / DanishTaxReport
  → Dashboard (Box 20/58/346) / PDF Report
```

### Engine Modules (`src/lib/engine/`)

| Module | Exports | Purpose |
|--------|---------|---------|
| `fifo.ts` | `calculateFIFO`, `generateTaxSummary` | Original per-asset FIFO, Rubrik 38/66 output. **Do not modify** — kept as fallback. |
| `fifo-v2.ts` | `calculateFIFOv2`, `generateTaxSummaryV2` | Global FIFO (single lot pool per asset across all exchanges), financial contracts (Lagerbeskatning), Box 20/58/346 output. |
| `ledger.ts` | `buildLedger`, `getAccountBalance`, `getAccountHistory` | Double-entry ledger converting transactions into debit/credit pairs per account. |
| `transfer-matcher.ts` | `matchTransfers`, `filterMatchedTransfers` | Matches withdrawal↔deposit pairs (2h window, 0.1% amount tolerance, confidence scoring). |
| `validator.ts` | `validateTransactions` | Pre-calculation checks: negative balances, orphaned transfers, duplicates, missing prices, suspicious patterns. |
| `index.ts` | Re-exports all above | Single import point: `import { calculateFIFOv2, validateTransactions, ... } from '@/lib/engine'` |

### Services (`src/lib/services/`)

| Module | Purpose |
|--------|---------|
| `price-service.ts` | CoinGecko price lookups (65+ coins), search API fallback, localStorage cache, dynamic forex via forex-service. |
| `forex-service.ts` | Historical USD/DKK and EUR/DKK rates via ECB API. Exports `getUsdToDkkRate`, `getEurToDkkRate`, `convertToDKK`. Falls back to 6.9/7.46. |
| `report-generator.ts` | jsPDF PDF with Box 20/58/346 summary, FIFO audit trail, Lagerbeskatning section, methodology page in Danish. |

### Parsers (`src/lib/parsers/`)

Each implements `ExchangeParser` (`detect` + `parse`). Auto-detection in `index.ts`. Supported: Binance (ledger + trade), Kraken (ledger + trade, X/Z prefix normalization), Coinbase (metadata skip).

### State (`src/store/tax-store.ts`)

Zustand store: `transactions`, `importedFiles`, `taxSummary`, `selectedYear`, `validationIssues`, `transferMatches`. Client-side only.

### UI Components (`src/components/dashboard/`)

| Component | Purpose |
|-----------|---------|
| `TaxSummary.tsx` | Box 20/58/346 cards, gains/losses/net, airdrop income, health badge |
| `ValidationPanel.tsx` | Validation issues grouped by severity (error/warning/info) |
| `TransferMatches.tsx` | Matched withdrawal↔deposit pairs with confidence badges |
| `TransactionTable.tsx` | Filterable/sortable transaction table |
| `DisposalLog.tsx` | Expandable FIFO disposal rows with lot matches |
| `AssetBreakdown.tsx` | Per-asset bar chart + cards |

### Type System (`src/lib/types/`)

**`index.ts`** — Core types (unchanged) + v2 extensions:
- Core: `Transaction`, `CostBasisLot`, `DisposalResult`, `LotMatch`, `TaxYearSummary`, `TaxWarning`
- v2: `LedgerEntry`, `SubAccount`, `TransferMatch`, `FinancialContract`, `ValidationIssue`, `FinancialContractResult`, `DanishTaxReport`
- `ExtendedTransactionType` adds `open_long`, `open_short`, `close_long`, `close_short`, `liquidation`, `funding_fee`

**`tax-report.ts`** — JSON-serializable response types for API endpoints.

### Database (`prisma/schema.prisma`)

SQLite schema with 13 models. **Schema only — no migration/connection yet.** Models: SubAccount, ImportedFile, Transaction, LedgerEntry, CostBasisLot, DisposalResult, LotMatch, TransferMatch, FinancialContract, FinancialContractResult, ValidationIssue, TaxReport.

## Danish Tax Rules

- **FIFO**: Oldest lots consumed first per asset globally (v2) or per-exchange (v1).
- **Box 20**: Spot crypto gains (Realisationsprincippet).
- **Box 58**: Spot crypto losses (kept separate — asymmetric taxation).
- **Box 346**: Financial contracts — Lagerbeskatning (mark-to-market at year-end, Kursgevinstloven §29).
- **Fee handling**: Buy fees increase cost basis. Sell fees reduce proceeds.
- **Transfers**: Not taxable — matched via transfer-matcher to prevent phantom events.
- **Airdrops/staking**: Income at market value (Statsskatteloven §4), also creates cost basis lot.
- **All amounts in DKK**. Danish formatting: `1.234,56 kr.`

## Key Patterns

- Import alias `@/*` → `src/` (tsconfig.json + vitest.config.ts)
- `src/lib/format.ts`: `formatDKK()`, `formatNumber()`, `formatDate()` for Danish locale
- shadcn/ui in `src/components/ui/` (New York style, dark theme default)
- v1 engine (`fifo.ts`) untouched for backward compatibility — v2 (`fifo-v2.ts`) is the default path
- `src/app/page.tsx` wires: validate → match transfers → FIFO → dashboard

## Adding a New Exchange Parser

1. Create `src/lib/parsers/{exchange}.ts` implementing `ExchangeParser`
2. Add to `parsers` array in `src/lib/parsers/index.ts`
3. Add tests in `__tests__/parsers/parsers.test.ts`

## Test Structure

| File | Count | Covers |
|------|-------|--------|
| `__tests__/engine/fifo.test.ts` | 17 | Original FIFO engine (do not remove) |
| `__tests__/engine/fifo-v2.test.ts` | 22 | Global FIFO, financial contracts, box mapping |
| `__tests__/engine/ledger.test.ts` | 9 | Double-entry ledger |
| `__tests__/engine/transfer-matcher.test.ts` | 9 | Transfer matching + filtering |
| `__tests__/engine/validator.test.ts` | 8 | All 5 validation checks |
| `__tests__/parsers/parsers.test.ts` | 49 | Binance, Kraken, Coinbase, auto-detect |
| `__tests__/e2e/sample-data.test.ts` | 4 | CSV → FIFO → summary end-to-end |
