// ============================================================================
// FIFO (First-In-First-Out) Calculation Engine for Danish Crypto Tax
// Implements Statsskatteloven rules: FIFO disposal, asymmetric gain/loss
// ============================================================================

import type {
  Transaction,
  CostBasisLot,
  DisposalResult,
  LotMatch,
  TaxYearSummary,
  TaxWarning,
} from '@/lib/types';

let lotCounter = 0;
let disposalCounter = 0;

function resetCounters(): void {
  lotCounter = 0;
  disposalCounter = 0;
}

function nextLotId(): string {
  return `lot-${++lotCounter}`;
}

function nextDisposalId(): string {
  return `disposal-${++disposalCounter}`;
}

export interface FIFOResult {
  disposals: DisposalResult[];
  remainingLots: CostBasisLot[];
  warnings: TaxWarning[];
}

/**
 * Run FIFO calculation on a list of transactions.
 * - Buys create cost basis lots
 * - Sells consume lots in FIFO order (oldest first) per asset
 * - Transfers are ignored (not taxable events in Denmark)
 * - Airdrops/staking create lots at market value (taxable income)
 */
export function calculateFIFO(transactions: Transaction[]): FIFOResult {
  resetCounters();

  const sorted = [...transactions].sort(
    (a, b) => a.date.getTime() - b.date.getTime()
  );

  // Per-asset lot queues, keyed by asset symbol
  const lotsByAsset = new Map<string, CostBasisLot[]>();
  const disposals: DisposalResult[] = [];
  const warnings: TaxWarning[] = [];

  for (const tx of sorted) {
    switch (tx.type) {
      case 'buy': {
        const lots = lotsByAsset.get(tx.asset) ?? [];
        const costBasis = tx.totalDKK + tx.fee; // fee increases cost basis
        const costPerUnit = costBasis / tx.amount;
        lots.push({
          id: nextLotId(),
          date: tx.date,
          asset: tx.asset,
          originalAmount: tx.amount,
          remainingAmount: tx.amount,
          costPerUnit,
          totalCost: costBasis,
          exchange: tx.exchange,
          transactionId: tx.id,
        });
        lotsByAsset.set(tx.asset, lots);
        break;
      }

      case 'sell': {
        const lots = lotsByAsset.get(tx.asset) ?? [];
        let remaining = tx.amount;
        const lotMatches: LotMatch[] = [];
        let totalCostBasis = 0;

        // Proceeds = total sale value minus sell fee
        const proceeds = tx.totalDKK - tx.fee;

        // Consume lots in FIFO order
        for (const lot of lots) {
          if (remaining <= 0) break;
          if (lot.remainingAmount <= 0) continue;

          const used = Math.min(lot.remainingAmount, remaining);
          const costBasisUsed = used * lot.costPerUnit;

          lotMatches.push({
            lotId: lot.id,
            lotDate: lot.date,
            amountUsed: used,
            costPerUnit: lot.costPerUnit,
            costBasisUsed,
          });

          totalCostBasis += costBasisUsed;
          lot.remainingAmount -= used;
          remaining -= used;
        }

        if (remaining > 1e-10) {
          warnings.push({
            type: 'negative_balance',
            message: `Selling ${tx.amount} ${tx.asset} but only ${tx.amount - remaining} available. Missing cost basis for ${remaining} ${tx.asset}.`,
            transactionId: tx.id,
            severity: 'error',
          });
        }

        const gainLoss = proceeds - totalCostBasis;

        disposals.push({
          id: nextDisposalId(),
          date: tx.date,
          asset: tx.asset,
          amountSold: tx.amount,
          proceedsDKK: proceeds,
          costBasisDKK: totalCostBasis,
          gainLossDKK: gainLoss,
          fee: tx.fee,
          lotMatches,
          transactionId: tx.id,
        });
        break;
      }

      case 'transfer':
      case 'deposit':
      case 'withdrawal':
        // Not taxable events — skip
        break;

      case 'airdrop':
      case 'staking': {
        // Taxable income at market value; also creates a cost basis lot
        const lots = lotsByAsset.get(tx.asset) ?? [];
        lots.push({
          id: nextLotId(),
          date: tx.date,
          asset: tx.asset,
          originalAmount: tx.amount,
          remainingAmount: tx.amount,
          costPerUnit: tx.pricePerUnit,
          totalCost: tx.totalDKK,
          exchange: tx.exchange,
          transactionId: tx.id,
        });
        lotsByAsset.set(tx.asset, lots);
        break;
      }

      case 'fee':
        // Standalone fees are informational only
        break;

      default: {
        warnings.push({
          type: 'unknown_asset',
          message: `Unknown transaction type: ${(tx as Transaction).type}`,
          transactionId: tx.id,
          severity: 'warning',
        });
      }
    }
  }

  // Check for missing price data
  for (const tx of sorted) {
    if (
      (tx.type === 'buy' || tx.type === 'sell') &&
      tx.pricePerUnit === 0
    ) {
      warnings.push({
        type: 'missing_price',
        message: `Transaction ${tx.id} for ${tx.asset} has price 0 DKK.`,
        transactionId: tx.id,
        severity: 'warning',
      });
    }
  }

  // Collect remaining lots (with remaining amount > 0)
  const remainingLots: CostBasisLot[] = [];
  for (const lots of lotsByAsset.values()) {
    for (const lot of lots) {
      if (lot.remainingAmount > 1e-10) {
        remainingLots.push(lot);
      }
    }
  }

  return { disposals, remainingLots, warnings };
}

/**
 * Generate a tax year summary from FIFO results.
 * Gains (Rubrik 38) and losses (Rubrik 66) are kept separate per Danish tax law.
 */
export function generateTaxSummary(
  disposals: DisposalResult[],
  remainingLots: CostBasisLot[],
  year: number,
  transactions: Transaction[]
): TaxYearSummary {
  const yearDisposals = disposals.filter(
    (d) => d.date.getFullYear() === year
  );

  let totalGains = 0;
  let totalLosses = 0;

  for (const d of yearDisposals) {
    if (d.gainLossDKK > 0) {
      totalGains += d.gainLossDKK;
    } else {
      totalLosses += d.gainLossDKK; // negative value
    }
  }

  // Airdrop/staking income for the year
  const incomeFromAirdrops = transactions
    .filter(
      (tx) =>
        (tx.type === 'airdrop' || tx.type === 'staking') &&
        tx.date.getFullYear() === year
    )
    .reduce((sum, tx) => sum + tx.totalDKK, 0);

  const yearTransactions = transactions.filter(
    (tx) => tx.date.getFullYear() === year
  );

  // Collect warnings specific to year transactions
  const warnings: TaxWarning[] = [];

  return {
    year,
    totalGains,
    totalLosses,
    netResult: totalGains + totalLosses,
    disposals: yearDisposals,
    remainingLots,
    incomeFromAirdrops,
    transactionCount: yearTransactions.length,
    warnings,
  };
}
