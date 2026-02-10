// ============================================================================
// FIFO v2 Engine — Global FIFO with Financial Contracts (Lagerbeskatning)
// Extends the v1 engine with:
//   - Global lot pool per asset (across ALL exchanges/accounts)
//   - Financial contract support (perpetuals, futures, options)
//   - Extended transaction type support
//   - Danish tax report with Box 20/58/346
// ============================================================================

import type {
  Transaction,
  CostBasisLot,
  DisposalResult,
  LotMatch,
  TaxWarning,
  FinancialContract,
  FinancialContractResult,
  DanishTaxReport,
  ExtendedTransactionType,
} from '@/lib/types';

let lotCounter = 0;
let disposalCounter = 0;
let contractCounter = 0;

function resetCounters(): void {
  lotCounter = 0;
  disposalCounter = 0;
  contractCounter = 0;
}

function nextLotId(): string { return `v2-lot-${++lotCounter}`; }
function nextDisposalId(): string { return `v2-disposal-${++disposalCounter}`; }
function nextContractId(): string { return `v2-contract-${++contractCounter}`; }

export interface FIFOv2Options {
  includeFinancialContracts?: boolean;
  yearEndPrices?: Map<string, number>;
}

export interface FIFOv2Result {
  disposals: DisposalResult[];
  remainingLots: CostBasisLot[];
  warnings: TaxWarning[];
  financialContractResults: FinancialContractResult[];
  openPositions: FinancialContract[];
}

/**
 * FIFO v2 Engine — Global FIFO with Financial Contracts
 *
 * Key differences from v1:
 * - Global lot pool per asset (across ALL exchanges/accounts)
 * - Financial contract support (Lagerbeskatning)
 * - Extended transaction type support
 */
export function calculateFIFOv2(
  transactions: Transaction[],
  options?: FIFOv2Options,
): FIFOv2Result {
  resetCounters();

  const sorted = [...transactions].sort(
    (a, b) => a.date.getTime() - b.date.getTime()
  );

  // GLOBAL lot pool per asset (not per exchange like v1)
  const lotsByAsset = new Map<string, CostBasisLot[]>();
  const disposals: DisposalResult[] = [];
  const warnings: TaxWarning[] = [];

  // Financial contracts tracking
  const openPositions = new Map<string, FinancialContract>(); // key: asset-direction
  const contractResults: FinancialContractResult[] = [];

  for (const tx of sorted) {
    const txType = tx.type as ExtendedTransactionType;

    switch (txType) {
      case 'buy': {
        const lots = lotsByAsset.get(tx.asset) ?? [];
        const costBasis = tx.totalDKK + tx.fee;
        const costPerUnit = tx.amount > 0 ? costBasis / tx.amount : 0;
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
        const proceeds = tx.totalDKK - tx.fee;

        // Global FIFO: lots sorted by date across ALL exchanges
        lots.sort((a, b) => a.date.getTime() - b.date.getTime());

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
        break;

      case 'airdrop':
      case 'staking': {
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
        break;

      // Financial contract types
      case 'open_long':
      case 'open_short': {
        if (options?.includeFinancialContracts) {
          const direction = txType === 'open_long' ? 'long' : 'short';
          const posKey = `${tx.asset}-${direction}`;
          openPositions.set(posKey, {
            id: nextContractId(),
            type: 'perpetual',
            asset: tx.asset,
            openDate: tx.date,
            entryPrice: tx.pricePerUnit,
            size: tx.amount,
            direction,
            unrealizedPnl: 0,
            realizedPnl: 0,
            fundingFees: 0,
          });
        }
        break;
      }

      case 'close_long':
      case 'close_short': {
        if (options?.includeFinancialContracts) {
          const direction = txType === 'close_long' ? 'long' : 'short';
          const posKey = `${tx.asset}-${direction}`;
          const position = openPositions.get(posKey);

          if (position) {
            position.closeDate = tx.date;
            position.exitPrice = tx.pricePerUnit;

            // Calculate realized P&L
            let pnl: number;
            if (direction === 'long') {
              pnl = (tx.pricePerUnit - position.entryPrice) * position.size;
            } else {
              pnl = (position.entryPrice - tx.pricePerUnit) * position.size;
            }
            pnl -= tx.fee; // subtract fees
            position.realizedPnl = pnl;

            contractResults.push({
              contractId: position.id,
              asset: tx.asset,
              realizedPnl: pnl,
              unrealizedPnl: 0,
              fundingFees: position.fundingFees,
              taxationType: 'lagerbeskatning',
            });

            openPositions.delete(posKey);
          } else {
            warnings.push({
              type: 'missing_cost_basis',
              message: `Closing ${direction} position for ${tx.asset} but no open position found.`,
              transactionId: tx.id,
              severity: 'error',
            });
          }
        }
        break;
      }

      case 'liquidation': {
        if (options?.includeFinancialContracts) {
          // Find any open position for this asset
          for (const [posKey, position] of openPositions.entries()) {
            if (position.asset === tx.asset) {
              position.closeDate = tx.date;
              position.exitPrice = tx.pricePerUnit;

              let pnl: number;
              if (position.direction === 'long') {
                pnl = (tx.pricePerUnit - position.entryPrice) * position.size;
              } else {
                pnl = (position.entryPrice - tx.pricePerUnit) * position.size;
              }
              pnl -= tx.fee;
              position.realizedPnl = pnl;

              contractResults.push({
                contractId: position.id,
                asset: tx.asset,
                realizedPnl: pnl,
                unrealizedPnl: 0,
                fundingFees: position.fundingFees,
                taxationType: 'lagerbeskatning',
              });

              openPositions.delete(posKey);
              break; // liquidate one position at a time
            }
          }
        }
        break;
      }

      case 'funding_fee': {
        if (options?.includeFinancialContracts) {
          // Add funding fee to any open position for this asset
          for (const position of openPositions.values()) {
            if (position.asset === tx.asset) {
              position.fundingFees += tx.totalDKK;
              break;
            }
          }
        }
        break;
      }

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

  // Check missing prices
  for (const tx of sorted) {
    if ((tx.type === 'buy' || tx.type === 'sell') && tx.pricePerUnit === 0) {
      warnings.push({
        type: 'missing_price',
        message: `Transaction ${tx.id} for ${tx.asset} has price 0 DKK.`,
        transactionId: tx.id,
        severity: 'warning',
      });
    }
  }

  // Year-end mark-to-market for open positions (Lagerbeskatning)
  if (options?.includeFinancialContracts && options?.yearEndPrices) {
    for (const position of openPositions.values()) {
      const currentPrice = options.yearEndPrices.get(position.asset);
      if (currentPrice !== undefined) {
        let unrealizedPnl: number;
        if (position.direction === 'long') {
          unrealizedPnl = (currentPrice - position.entryPrice) * position.size;
        } else {
          unrealizedPnl = (position.entryPrice - currentPrice) * position.size;
        }
        unrealizedPnl -= position.fundingFees;
        position.unrealizedPnl = unrealizedPnl;

        contractResults.push({
          contractId: position.id,
          asset: position.asset,
          realizedPnl: 0,
          unrealizedPnl,
          fundingFees: position.fundingFees,
          taxationType: 'lagerbeskatning',
        });
      }
    }
  }

  // Collect remaining lots
  const remainingLots: CostBasisLot[] = [];
  for (const lots of lotsByAsset.values()) {
    for (const lot of lots) {
      if (lot.remainingAmount > 1e-10) {
        remainingLots.push(lot);
      }
    }
  }

  return {
    disposals,
    remainingLots,
    warnings,
    financialContractResults: contractResults,
    openPositions: Array.from(openPositions.values()),
  };
}

/**
 * Generate Danish tax report with Box 20/58/346.
 */
export function generateTaxSummaryV2(
  result: FIFOv2Result,
  year: number,
  transactions: Transaction[],
): DanishTaxReport {
  const yearDisposals = result.disposals.filter(d => d.date.getFullYear() === year);

  let box20 = 0; // gains
  let box58 = 0; // losses (as positive number)

  for (const d of yearDisposals) {
    if (d.gainLossDKK > 0) {
      box20 += d.gainLossDKK;
    } else {
      box58 += Math.abs(d.gainLossDKK);
    }
  }

  // Box 346: financial contract results
  const box346 = result.financialContractResults.reduce(
    (sum, r) => sum + r.realizedPnl + r.unrealizedPnl,
    0,
  );

  const incomeFromAirdrops = transactions
    .filter(tx =>
      (tx.type === 'airdrop' || tx.type === 'staking') &&
      tx.date.getFullYear() === year
    )
    .reduce((sum, tx) => sum + tx.totalDKK, 0);

  const yearTransactions = transactions.filter(tx => tx.date.getFullYear() === year);

  return {
    year,
    box20,
    box58,
    box346,
    incomeFromAirdrops,
    netResult: box20 - box58 + box346,
    disposals: yearDisposals,
    financialContractResults: result.financialContractResults,
    transferMatches: [],
    validationIssues: [],
    remainingLots: result.remainingLots,
    transactionCount: yearTransactions.length,
    warnings: result.warnings,
    metadata: {
      generatedAt: new Date(),
      engineVersion: '2.0.0',
      taxRulesVersion: 'DK-2024',
    },
  };
}
