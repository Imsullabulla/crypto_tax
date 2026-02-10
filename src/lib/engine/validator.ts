import type { Transaction, ValidationIssue } from '@/lib/types';

let issueCounter = 0;
function nextIssueId(): string { return `issue-${++issueCounter}`; }

/**
 * Validate transactions and detect potential issues before FIFO calculation.
 */
export function validateTransactions(transactions: Transaction[]): ValidationIssue[] {
  issueCounter = 0;
  const issues: ValidationIssue[] = [];

  issues.push(...detectNegativeBalances(transactions));
  issues.push(...detectOrphanedTransfers(transactions));
  issues.push(...detectDuplicates(transactions));
  issues.push(...detectMissingPrices(transactions));
  issues.push(...detectSuspiciousPatterns(transactions));

  return issues;
}

function detectNegativeBalances(transactions: Transaction[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const sorted = [...transactions].sort((a, b) => a.date.getTime() - b.date.getTime());
  const balances = new Map<string, number>();

  for (const tx of sorted) {
    const current = balances.get(tx.asset) ?? 0;

    if (tx.type === 'buy' || tx.type === 'airdrop' || tx.type === 'staking' || tx.type === 'deposit') {
      balances.set(tx.asset, current + tx.amount);
    } else if (tx.type === 'sell' || tx.type === 'withdrawal') {
      const newBalance = current - tx.amount;
      if (newBalance < -1e-10) {
        issues.push({
          id: nextIssueId(),
          type: 'negative_balance',
          severity: 'error',
          message: `${tx.asset} balance goes negative (${newBalance.toFixed(8)}) after ${tx.type} of ${tx.amount} on ${tx.date.toISOString().slice(0, 10)}`,
          transactionIds: [tx.id],
          suggestion: 'Check for missing buy/deposit transactions or incorrect amounts.',
        });
      }
      balances.set(tx.asset, newBalance);
    }
  }

  return issues;
}

function detectOrphanedTransfers(transactions: Transaction[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const withdrawals = transactions.filter(tx => tx.type === 'withdrawal');
  const deposits = transactions.filter(tx => tx.type === 'deposit');

  for (const w of withdrawals) {
    const hasMatch = deposits.some(d =>
      d.asset === w.asset &&
      Math.abs(d.amount - w.amount) / w.amount < 0.01 &&
      Math.abs(d.date.getTime() - w.date.getTime()) < 86_400_000 // 24h
    );
    if (!hasMatch) {
      issues.push({
        id: nextIssueId(),
        type: 'orphaned_transfer',
        severity: 'warning',
        message: `Withdrawal of ${w.amount} ${w.asset} from ${w.exchange} on ${w.date.toISOString().slice(0, 10)} has no matching deposit.`,
        transactionIds: [w.id],
        suggestion: 'Import the destination wallet/exchange CSV to match this transfer.',
      });
    }
  }

  for (const d of deposits) {
    const hasMatch = withdrawals.some(w =>
      w.asset === d.asset &&
      Math.abs(w.amount - d.amount) / d.amount < 0.01 &&
      Math.abs(w.date.getTime() - d.date.getTime()) < 86_400_000
    );
    if (!hasMatch) {
      issues.push({
        id: nextIssueId(),
        type: 'orphaned_transfer',
        severity: 'warning',
        message: `Deposit of ${d.amount} ${d.asset} to ${d.exchange} on ${d.date.toISOString().slice(0, 10)} has no matching withdrawal.`,
        transactionIds: [d.id],
        suggestion: 'Import the source wallet/exchange CSV to match this transfer.',
      });
    }
  }

  return issues;
}

function detectDuplicates(transactions: Transaction[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Map<string, Transaction>();

  for (const tx of transactions) {
    const key = `${tx.date.toISOString()}-${tx.asset}-${tx.amount}-${tx.type}-${tx.exchange}`;
    const existing = seen.get(key);
    if (existing) {
      issues.push({
        id: nextIssueId(),
        type: 'duplicate',
        severity: 'warning',
        message: `Potential duplicate: ${tx.type} ${tx.amount} ${tx.asset} on ${tx.exchange} at ${tx.date.toISOString().slice(0, 19)}`,
        transactionIds: [existing.id, tx.id],
        suggestion: 'Review these transactions and remove duplicates if confirmed.',
      });
    } else {
      seen.set(key, tx);
    }
  }

  return issues;
}

function detectMissingPrices(transactions: Transaction[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const tx of transactions) {
    if ((tx.type === 'buy' || tx.type === 'sell') && tx.pricePerUnit === 0) {
      issues.push({
        id: nextIssueId(),
        type: 'missing_price',
        severity: 'warning',
        message: `${tx.type} of ${tx.amount} ${tx.asset} on ${tx.date.toISOString().slice(0, 10)} has no price data (0 DKK).`,
        transactionIds: [tx.id],
        suggestion: 'Fetch historical price or manually set the price per unit.',
      });
    }
  }

  return issues;
}

function detectSuspiciousPatterns(transactions: Transaction[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  // Calculate average amount per asset for buys and sells
  const assetAmounts = new Map<string, number[]>();
  for (const tx of transactions) {
    if (tx.type !== 'buy' && tx.type !== 'sell') continue;
    const amounts = assetAmounts.get(tx.asset) ?? [];
    amounts.push(tx.totalDKK);
    assetAmounts.set(tx.asset, amounts);
  }

  for (const tx of transactions) {
    if (tx.type !== 'buy' && tx.type !== 'sell') continue;
    const amounts = assetAmounts.get(tx.asset);
    if (!amounts || amounts.length < 3) continue;

    const avg = amounts.reduce((s, a) => s + a, 0) / amounts.length;
    if (avg > 0 && tx.totalDKK > avg * 10) {
      issues.push({
        id: nextIssueId(),
        type: 'suspicious_pattern',
        severity: 'info',
        message: `Unusually large ${tx.type}: ${tx.totalDKK.toFixed(2)} DKK of ${tx.asset} (average is ${avg.toFixed(2)} DKK).`,
        transactionIds: [tx.id],
        suggestion: 'Verify this transaction amount is correct.',
      });
    }
  }

  return issues;
}
