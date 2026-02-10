import type { Transaction, LedgerEntry } from '@/lib/types';

let entryCounter = 0;
function nextEntryId(): string { return `entry-${++entryCounter}`; }

/**
 * Build a double-entry ledger from transactions.
 * Every transaction produces debit+credit entry pairs.
 */
export function buildLedger(transactions: Transaction[]): LedgerEntry[] {
  entryCounter = 0;
  const sorted = [...transactions].sort((a, b) => a.date.getTime() - b.date.getTime());
  const entries: LedgerEntry[] = [];

  for (const tx of sorted) {
    switch (tx.type) {
      case 'buy': {
        // Debit crypto account (asset received), credit fiat account (DKK paid)
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `fiat:${tx.exchange}`, accountTo: `crypto:${tx.asset}:${tx.exchange}`,
          asset: tx.asset, amount: tx.amount, type: 'debit',
          memo: `Buy ${tx.amount} ${tx.asset} at ${tx.pricePerUnit} DKK`,
        });
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `fiat:${tx.exchange}`, accountTo: `crypto:${tx.asset}:${tx.exchange}`,
          asset: 'DKK', amount: tx.totalDKK + tx.fee, type: 'credit',
          memo: `Payment for ${tx.amount} ${tx.asset} + ${tx.fee} DKK fee`,
        });
        break;
      }
      case 'sell': {
        // Credit crypto account (asset sent), debit fiat account (DKK received)
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `crypto:${tx.asset}:${tx.exchange}`, accountTo: `fiat:${tx.exchange}`,
          asset: tx.asset, amount: tx.amount, type: 'credit',
          memo: `Sell ${tx.amount} ${tx.asset} at ${tx.pricePerUnit} DKK`,
        });
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `crypto:${tx.asset}:${tx.exchange}`, accountTo: `fiat:${tx.exchange}`,
          asset: 'DKK', amount: tx.totalDKK - tx.fee, type: 'debit',
          memo: `Proceeds from ${tx.amount} ${tx.asset} - ${tx.fee} DKK fee`,
        });
        break;
      }
      case 'transfer':
      case 'withdrawal': {
        // Credit source, debit destination
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `crypto:${tx.asset}:${tx.exchange}`, accountTo: `crypto:${tx.asset}:external`,
          asset: tx.asset, amount: tx.amount, type: 'credit',
          memo: `Withdraw ${tx.amount} ${tx.asset} from ${tx.exchange}`,
        });
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `crypto:${tx.asset}:${tx.exchange}`, accountTo: `crypto:${tx.asset}:external`,
          asset: tx.asset, amount: tx.amount, type: 'debit',
          memo: `Deposit ${tx.amount} ${tx.asset} to external`,
        });
        break;
      }
      case 'deposit': {
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `external`, accountTo: `crypto:${tx.asset}:${tx.exchange}`,
          asset: tx.asset, amount: tx.amount, type: 'debit',
          memo: `Deposit ${tx.amount} ${tx.asset} to ${tx.exchange}`,
        });
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `external`, accountTo: `crypto:${tx.asset}:${tx.exchange}`,
          asset: tx.asset, amount: tx.amount, type: 'credit',
          memo: `Source of ${tx.amount} ${tx.asset} deposit`,
        });
        break;
      }
      case 'airdrop':
      case 'staking': {
        // Income: debit crypto (received), credit income account
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `income:${tx.type}`, accountTo: `crypto:${tx.asset}:${tx.exchange}`,
          asset: tx.asset, amount: tx.amount, type: 'debit',
          memo: `${tx.type} income: ${tx.amount} ${tx.asset}`,
        });
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `income:${tx.type}`, accountTo: `crypto:${tx.asset}:${tx.exchange}`,
          asset: 'DKK', amount: tx.totalDKK, type: 'credit',
          memo: `${tx.type} income value: ${tx.totalDKK} DKK`,
        });
        break;
      }
      case 'fee': {
        entries.push({
          id: nextEntryId(), date: tx.date, transactionId: tx.id,
          accountFrom: `crypto:${tx.asset}:${tx.exchange}`, accountTo: `fees:${tx.exchange}`,
          asset: tx.asset, amount: tx.amount, type: 'credit',
          memo: `Fee: ${tx.amount} ${tx.asset}`,
        });
        break;
      }
    }
  }

  return entries;
}

/** Get balance of a specific asset across all accounts or a specific account */
export function getAccountBalance(entries: LedgerEntry[], asset: string, accountPattern?: string): number {
  let balance = 0;
  for (const entry of entries) {
    if (entry.asset !== asset) continue;
    if (accountPattern && !entry.accountTo.includes(accountPattern) && !entry.accountFrom.includes(accountPattern)) continue;
    if (entry.type === 'debit') balance += entry.amount;
    else balance -= entry.amount;
  }
  return balance;
}

/** Get all entries for a specific account */
export function getAccountHistory(entries: LedgerEntry[], accountPattern: string): LedgerEntry[] {
  return entries.filter(e => e.accountFrom.includes(accountPattern) || e.accountTo.includes(accountPattern));
}
