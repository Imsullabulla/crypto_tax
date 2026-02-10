import type { Transaction, TransferMatch } from '@/lib/types';

export interface TransferMatchOptions {
  timeWindowMs?: number;       // Default: 7200000 (2 hours)
  amountTolerance?: number;    // Default: 0.001 (0.1%)
  requireSameAsset?: boolean;  // Default: true
}

const DEFAULT_OPTIONS: Required<TransferMatchOptions> = {
  timeWindowMs: 7_200_000,
  amountTolerance: 0.001,
  requireSameAsset: true,
};

let matchCounter = 0;

/**
 * Match withdrawal transactions with deposit transactions.
 * A match requires: same asset, amount within tolerance, time within window.
 */
export function matchTransfers(
  transactions: Transaction[],
  options?: TransferMatchOptions,
): TransferMatch[] {
  matchCounter = 0;
  const opts = { ...DEFAULT_OPTIONS, ...options };

  const withdrawals = transactions.filter(tx => tx.type === 'withdrawal');
  const deposits = transactions.filter(tx => tx.type === 'deposit');

  const matched = new Set<string>();
  const results: TransferMatch[] = [];

  for (const w of withdrawals) {
    let bestMatch: { deposit: Transaction; confidence: number; timeDelta: number } | null = null;

    for (const d of deposits) {
      if (matched.has(d.id)) continue;
      if (opts.requireSameAsset && w.asset !== d.asset) continue;

      // Check time window
      const timeDelta = d.date.getTime() - w.date.getTime();
      if (timeDelta < 0 || timeDelta > opts.timeWindowMs) continue;

      // Check amount tolerance
      const amountDiff = Math.abs(w.amount - d.amount) / w.amount;
      if (amountDiff > opts.amountTolerance) continue;

      // Calculate confidence: amount match component (0.8–1.0 range)
      let confidence = 1.0;
      if (amountDiff > 0) {
        // Scale from 1.0 (exact) to 0.8 (at tolerance boundary)
        confidence = 1.0 - (amountDiff / opts.amountTolerance) * 0.2;
      }
      // Time proximity: slight penalty for later matches (max 5% reduction)
      const timeRatio = timeDelta / opts.timeWindowMs;
      confidence *= (1.0 - timeRatio * 0.05);

      if (!bestMatch || confidence > bestMatch.confidence) {
        bestMatch = { deposit: d, confidence, timeDelta };
      }
    }

    if (bestMatch) {
      matched.add(bestMatch.deposit.id);
      results.push({
        id: `match-${++matchCounter}`,
        withdrawalTxId: w.id,
        depositTxId: bestMatch.deposit.id,
        asset: w.asset,
        amount: w.amount,
        timeDeltaMs: bestMatch.timeDelta,
        confidence: Math.round(bestMatch.confidence * 100) / 100,
        status: 'matched',
      });
    }
  }

  return results;
}

/**
 * Filter out matched transfer pairs and collapse them into single 'transfer' transactions.
 */
export function filterMatchedTransfers(
  transactions: Transaction[],
  matches: TransferMatch[],
): Transaction[] {
  const matchedIds = new Set<string>();
  for (const m of matches) {
    matchedIds.add(m.withdrawalTxId);
    matchedIds.add(m.depositTxId);
  }

  const result: Transaction[] = [];

  for (const tx of transactions) {
    if (matchedIds.has(tx.id)) {
      // Check if this is the withdrawal side (we create the transfer from it)
      const match = matches.find(m => m.withdrawalTxId === tx.id);
      if (match) {
        result.push({
          ...tx,
          type: 'transfer',
          notes: `Matched transfer: ${tx.exchange} → deposit (confidence: ${match.confidence})`,
        });
      }
      // Skip deposit side (already represented by the transfer)
    } else {
      result.push(tx);
    }
  }

  return result;
}
