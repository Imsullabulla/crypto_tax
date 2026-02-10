// ============================================================================
// Tax Report JSON Response Types
// ============================================================================

import type {
  DisposalResult,
  CostBasisLot,
  TransferMatch,
  ValidationIssue,
  FinancialContractResult,
  TaxWarning,
} from './index';

/** Summary of a single disposal for the API response */
export interface DisposalSummaryJSON {
  id: string;
  date: string; // ISO 8601
  asset: string;
  amountSold: number;
  proceedsDKK: number;
  costBasisDKK: number;
  gainLossDKK: number;
  fee: number;
  lotMatches: {
    lotId: string;
    lotDate: string; // ISO 8601
    amountUsed: number;
    costPerUnit: number;
    costBasisUsed: number;
  }[];
}

/** Financial contract result in JSON-serializable form */
export interface FinancialContractResultJSON {
  contractId: string;
  asset: string;
  realizedPnl: number;
  unrealizedPnl: number;
  fundingFees: number;
  taxationType: 'lagerbeskatning';
}

/** Transfer match in JSON-serializable form */
export interface TransferMatchJSON {
  id: string;
  withdrawalTxId: string;
  depositTxId: string;
  asset: string;
  amount: number;
  timeDeltaMs: number;
  confidence: number;
  status: 'matched' | 'unmatched' | 'manual';
}

/** Validation issue in JSON-serializable form */
export interface ValidationIssueJSON {
  id: string;
  type: ValidationIssue['type'];
  severity: ValidationIssue['severity'];
  message: string;
  transactionIds: string[];
  suggestion?: string;
}

/** Remaining cost basis lot in JSON-serializable form */
export interface CostBasisLotJSON {
  id: string;
  date: string; // ISO 8601
  asset: string;
  originalAmount: number;
  remainingAmount: number;
  costPerUnit: number;
  totalCost: number;
  exchange: string;
  transactionId: string;
}

/** Full tax report API response (Box 20/58/346) */
export interface TaxReportJSON {
  year: number;
  box20: number;
  box58: number;
  box346: number;
  incomeFromAirdrops: number;
  netResult: number;
  disposals: DisposalSummaryJSON[];
  financialContractResults: FinancialContractResultJSON[];
  transferMatches: TransferMatchJSON[];
  validationIssues: ValidationIssueJSON[];
  remainingLots: CostBasisLotJSON[];
  transactionCount: number;
  warnings: TaxWarningJSON[];
  metadata: {
    generatedAt: string; // ISO 8601
    engineVersion: string;
    taxRulesVersion: string;
  };
}

/** Tax warning in JSON-serializable form */
export interface TaxWarningJSON {
  type: TaxWarning['type'];
  message: string;
  transactionId?: string;
  severity: TaxWarning['severity'];
}

/** Multi-year report summary */
export interface TaxReportListJSON {
  reports: TaxReportSummaryJSON[];
  totalYears: number;
}

/** Summary for listing reports (without full disposal details) */
export interface TaxReportSummaryJSON {
  year: number;
  box20: number;
  box58: number;
  box346: number;
  incomeFromAirdrops: number;
  netResult: number;
  transactionCount: number;
  warningCount: number;
  errorCount: number;
  generatedAt: string; // ISO 8601
}

// ============================================================================
// Serialization helpers
// ============================================================================

/** Convert a DisposalResult to its JSON-serializable form */
export function disposalToJSON(d: DisposalResult): DisposalSummaryJSON {
  return {
    id: d.id,
    date: d.date.toISOString(),
    asset: d.asset,
    amountSold: d.amountSold,
    proceedsDKK: d.proceedsDKK,
    costBasisDKK: d.costBasisDKK,
    gainLossDKK: d.gainLossDKK,
    fee: d.fee,
    lotMatches: d.lotMatches.map((m) => ({
      lotId: m.lotId,
      lotDate: m.lotDate.toISOString(),
      amountUsed: m.amountUsed,
      costPerUnit: m.costPerUnit,
      costBasisUsed: m.costBasisUsed,
    })),
  };
}

/** Convert a CostBasisLot to its JSON-serializable form */
export function costBasisLotToJSON(lot: CostBasisLot): CostBasisLotJSON {
  return {
    id: lot.id,
    date: lot.date.toISOString(),
    asset: lot.asset,
    originalAmount: lot.originalAmount,
    remainingAmount: lot.remainingAmount,
    costPerUnit: lot.costPerUnit,
    totalCost: lot.totalCost,
    exchange: lot.exchange,
    transactionId: lot.transactionId,
  };
}

/** Convert a TransferMatch to its JSON-serializable form */
export function transferMatchToJSON(tm: TransferMatch): TransferMatchJSON {
  return {
    id: tm.id,
    withdrawalTxId: tm.withdrawalTxId,
    depositTxId: tm.depositTxId,
    asset: tm.asset,
    amount: tm.amount,
    timeDeltaMs: tm.timeDeltaMs,
    confidence: tm.confidence,
    status: tm.status,
  };
}

/** Convert a ValidationIssue to its JSON-serializable form */
export function validationIssueToJSON(vi: ValidationIssue): ValidationIssueJSON {
  return {
    id: vi.id,
    type: vi.type,
    severity: vi.severity,
    message: vi.message,
    transactionIds: vi.transactionIds,
    suggestion: vi.suggestion,
  };
}

/** Convert a FinancialContractResult to its JSON-serializable form */
export function financialContractResultToJSON(
  fcr: FinancialContractResult
): FinancialContractResultJSON {
  return {
    contractId: fcr.contractId,
    asset: fcr.asset,
    realizedPnl: fcr.realizedPnl,
    unrealizedPnl: fcr.unrealizedPnl,
    fundingFees: fcr.fundingFees,
    taxationType: fcr.taxationType,
  };
}
