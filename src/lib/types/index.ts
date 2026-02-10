// ============================================================================
// Danish Crypto Tax Engine - Core Type Definitions
// ============================================================================

/** Supported cryptocurrency exchanges */
export type Exchange = 'binance' | 'kraken' | 'coinbase' | 'manual';

/** Transaction types as relevant to Danish tax law */
export type TransactionType =
  | 'buy'        // Purchase of crypto (creates a cost basis lot)
  | 'sell'       // Sale of crypto (triggers FIFO disposal)
  | 'transfer'   // Transfer between own wallets (NOT a taxable event)
  | 'deposit'    // Fiat deposit (informational only)
  | 'withdrawal' // Fiat withdrawal (informational only)
  | 'fee'        // Standalone fee (e.g., network fee)
  | 'airdrop'    // Free tokens received (taxable as income at market value)
  | 'staking'    // Staking reward (taxable as income under Statsskatteloven §4);

/** Normalized transaction — the universal format all parsers must produce */
export interface Transaction {
  id: string;
  date: Date;
  type: TransactionType;
  asset: string;           // e.g., 'BTC', 'ETH', 'SOL'
  amount: number;          // Quantity of asset (always positive)
  pricePerUnit: number;    // Price per unit in DKK at time of transaction
  totalDKK: number;        // Total value in DKK (amount * pricePerUnit)
  fee: number;             // Fee in DKK
  feeAsset: string;        // Asset the fee was paid in (e.g., 'BNB', 'DKK')
  exchange: Exchange;
  sourceFileId?: string;            // Links transaction to imported file
  rawData?: Record<string, string>; // Original CSV row for audit trail
  notes?: string;
}

/** A FIFO cost basis lot — represents a "batch" of purchased crypto */
export interface CostBasisLot {
  id: string;
  date: Date;
  asset: string;
  originalAmount: number;  // Amount originally purchased
  remainingAmount: number; // Amount still held (not yet disposed)
  costPerUnit: number;     // Cost per unit in DKK (including proportional fees)
  totalCost: number;       // Total cost in DKK for original amount
  exchange: Exchange;
  transactionId: string;   // Reference to the buy transaction
}

/** Result of a FIFO disposal (sell) — shows which lots were consumed */
export interface DisposalResult {
  id: string;
  date: Date;
  asset: string;
  amountSold: number;
  proceedsDKK: number;        // Total sale proceeds in DKK
  costBasisDKK: number;       // Total cost basis consumed (FIFO)
  gainLossDKK: number;        // proceedsDKK - costBasisDKK
  fee: number;                // Fee in DKK
  lotMatches: LotMatch[];     // Detailed breakdown of which lots were used
  transactionId: string;      // Reference to the sell transaction
}

/** A single lot match within a disposal — shows exactly how much of each lot was used */
export interface LotMatch {
  lotId: string;
  lotDate: Date;
  amountUsed: number;
  costPerUnit: number;
  costBasisUsed: number;      // amountUsed * costPerUnit
}

/** Tax year summary — the final output for Skat reporting */
export interface TaxYearSummary {
  year: number;
  totalGains: number;         // Sum of all positive gainLossDKK (for Rubrik 38)
  totalLosses: number;        // Sum of all negative gainLossDKK (for Rubrik 66)
  netResult: number;          // totalGains + totalLosses
  disposals: DisposalResult[];
  remainingLots: CostBasisLot[];
  incomeFromAirdrops: number; // Taxable income from airdrops/staking
  transactionCount: number;
  warnings: TaxWarning[];
}

/** Warnings for missing data, suspicious transactions, etc. */
export interface TaxWarning {
  type: 'missing_price' | 'negative_balance' | 'missing_cost_basis' | 'large_transfer' | 'duplicate' | 'unknown_asset';
  message: string;
  transactionId?: string;
  severity: 'error' | 'warning' | 'info';
}

/** The complete application state */
export interface AppState {
  transactions: Transaction[];
  taxYears: Map<number, TaxYearSummary>;
  importedFiles: ImportedFile[];
  selectedYear: number;
  isCalculating: boolean;
}

/** Record of an imported file */
export interface ImportedFile {
  id: string;
  filename: string;
  exchange: Exchange;
  transactionCount: number;
  importedAt: Date;
  dateRange: { from: Date; to: Date };
}

/** Parser interface that all exchange parsers must implement */
export interface ExchangeParser {
  exchange: Exchange;
  detect(headers: string[]): boolean;
  parse(csvContent: string): ParseResult;
}

/** Result of parsing a CSV file */
export interface ParseResult {
  transactions: Transaction[];
  warnings: TaxWarning[];
  exchange: Exchange;
  rowsParsed: number;
  rowsSkipped: number;
}

/** Historical price lookup */
export interface PriceService {
  getPrice(asset: string, date: Date, currency?: string): Promise<number>;
  getPrices(requests: Array<{ asset: string; date: Date }>): Promise<Map<string, number>>;
}

// ============================================================================
// Extended Types for Professional Tax Engine v2
// ============================================================================

/** Double-entry ledger entry */
export interface LedgerEntry {
  id: string;
  date: Date;
  transactionId: string;
  accountFrom: string;
  accountTo: string;
  asset: string;
  amount: number;
  type: 'debit' | 'credit';
  memo?: string;
}

/** Sub-account representing a wallet or exchange account */
export interface SubAccount {
  id: string;
  name: string;
  type: 'exchange' | 'wallet' | 'defi';
  exchange?: Exchange;
}

/** Result of matching a withdrawal with a deposit */
export interface TransferMatch {
  id: string;
  withdrawalTxId: string;
  depositTxId: string;
  asset: string;
  amount: number;
  timeDeltaMs: number;
  confidence: number;
  status: 'matched' | 'unmatched' | 'manual';
}

/** Financial contract (perpetuals, futures, options) */
export interface FinancialContract {
  id: string;
  type: 'perpetual' | 'futures' | 'options';
  asset: string;
  openDate: Date;
  closeDate?: Date;
  entryPrice: number;
  exitPrice?: number;
  size: number;
  direction: 'long' | 'short';
  unrealizedPnl: number;
  realizedPnl: number;
  fundingFees: number;
}

/** Financial contract transaction types */
export type FinancialContractTransactionType =
  | 'open_long'
  | 'open_short'
  | 'close_long'
  | 'close_short'
  | 'liquidation'
  | 'funding_fee';

/** Extended transaction type including financial contracts */
export type ExtendedTransactionType = TransactionType | FinancialContractTransactionType;

/** Validation issue from pre-calculation checks */
export interface ValidationIssue {
  id: string;
  type: 'negative_balance' | 'orphaned_transfer' | 'duplicate' | 'missing_price' | 'suspicious_pattern' | 'unmatched_transfer';
  severity: 'error' | 'warning' | 'info';
  message: string;
  transactionIds: string[];
  suggestion?: string;
}

/** Result from financial contract calculation */
export interface FinancialContractResult {
  contractId: string;
  asset: string;
  realizedPnl: number;
  unrealizedPnl: number;
  fundingFees: number;
  taxationType: 'lagerbeskatning';
}

/** Danish tax report — Box 20/58/346 */
export interface DanishTaxReport {
  year: number;
  box20: number;          // Spot gains (positive)
  box58: number;          // Spot losses (as positive number)
  box346: number;         // Financial contracts (Lagerbeskatning)
  incomeFromAirdrops: number;
  netResult: number;
  disposals: DisposalResult[];
  financialContractResults: FinancialContractResult[];
  transferMatches: TransferMatch[];
  validationIssues: ValidationIssue[];
  remainingLots: CostBasisLot[];
  transactionCount: number;
  warnings: TaxWarning[];
  metadata: {
    generatedAt: Date;
    engineVersion: string;
    taxRulesVersion: string;
  };
}
