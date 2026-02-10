import { describe, it, expect } from 'vitest';
import { buildLedger, getAccountBalance, getAccountHistory } from '@/lib/engine/ledger';
import type { Transaction } from '@/lib/types';

function makeTx(overrides: Partial<Transaction> & Pick<Transaction, 'id' | 'date' | 'type' | 'asset' | 'amount' | 'pricePerUnit' | 'totalDKK'>): Transaction {
  return {
    fee: 0,
    feeAsset: 'DKK',
    exchange: 'manual',
    ...overrides,
  };
}

describe('buildLedger', () => {
  it('should create debit+credit pair for a buy', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, fee: 500 }),
    ];

    const entries = buildLedger(txs);

    expect(entries).toHaveLength(2);

    const debit = entries.find(e => e.type === 'debit');
    const credit = entries.find(e => e.type === 'credit');

    expect(debit).toBeDefined();
    expect(debit!.asset).toBe('BTC');
    expect(debit!.amount).toBe(1);
    expect(debit!.accountTo).toBe('crypto:BTC:manual');

    expect(credit).toBeDefined();
    expect(credit!.asset).toBe('DKK');
    expect(credit!.amount).toBe(100_500); // totalDKK + fee
  });

  it('should create entries for a sell', () => {
    const txs: Transaction[] = [
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000, fee: 300 }),
    ];

    const entries = buildLedger(txs);

    expect(entries).toHaveLength(2);

    const credit = entries.find(e => e.type === 'credit');
    const debit = entries.find(e => e.type === 'debit');

    expect(credit).toBeDefined();
    expect(credit!.asset).toBe('BTC');
    expect(credit!.amount).toBe(1);
    expect(credit!.accountFrom).toBe('crypto:BTC:manual');

    expect(debit).toBeDefined();
    expect(debit!.asset).toBe('DKK');
    expect(debit!.amount).toBe(149_700); // totalDKK - fee
  });

  it('should create entries for withdrawal/transfer', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-03-01'), type: 'withdrawal', asset: 'ETH', amount: 5, pricePerUnit: 20_000, totalDKK: 100_000, exchange: 'kraken' }),
    ];

    const entries = buildLedger(txs);

    expect(entries).toHaveLength(2);

    const credit = entries.find(e => e.type === 'credit');
    const debit = entries.find(e => e.type === 'debit');

    expect(credit).toBeDefined();
    expect(credit!.accountFrom).toBe('crypto:ETH:kraken');
    expect(credit!.accountTo).toBe('crypto:ETH:external');

    expect(debit).toBeDefined();
    expect(debit!.asset).toBe('ETH');
    expect(debit!.amount).toBe(5);
  });

  it('should create entries for airdrop with income account', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'a1', date: new Date('2024-01-15'), type: 'airdrop', asset: 'TOKEN', amount: 100, pricePerUnit: 10, totalDKK: 1_000 }),
    ];

    const entries = buildLedger(txs);

    expect(entries).toHaveLength(2);

    const debit = entries.find(e => e.type === 'debit');
    const credit = entries.find(e => e.type === 'credit');

    expect(debit).toBeDefined();
    expect(debit!.accountFrom).toBe('income:airdrop');
    expect(debit!.asset).toBe('TOKEN');
    expect(debit!.amount).toBe(100);

    expect(credit).toBeDefined();
    expect(credit!.accountFrom).toBe('income:airdrop');
    expect(credit!.asset).toBe('DKK');
    expect(credit!.amount).toBe(1_000);
  });

  it('should create entries for deposit', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'd1', date: new Date('2024-02-01'), type: 'deposit', asset: 'BTC', amount: 0.5, pricePerUnit: 100_000, totalDKK: 50_000, exchange: 'binance' }),
    ];

    const entries = buildLedger(txs);

    expect(entries).toHaveLength(2);

    const debit = entries.find(e => e.type === 'debit');
    expect(debit).toBeDefined();
    expect(debit!.accountFrom).toBe('external');
    expect(debit!.accountTo).toBe('crypto:BTC:binance');
    expect(debit!.amount).toBe(0.5);
  });

  it('should track balance across multiple transactions', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 2, pricePerUnit: 100_000, totalDKK: 200_000 }),
      makeTx({ id: 'b2', date: new Date('2024-02-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 110_000, totalDKK: 110_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1.5, pricePerUnit: 150_000, totalDKK: 225_000 }),
    ];

    const entries = buildLedger(txs);

    // 2 entries per buy (x2) + 2 entries per sell = 6
    expect(entries).toHaveLength(6);

    // BTC balance: bought 2 + 1 = 3, sold 1.5 → net debit of 1.5
    const btcBalance = getAccountBalance(entries, 'BTC');
    expect(btcBalance).toBeCloseTo(1.5);
  });

  it('should maintain multi-asset balance independence', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-01-01'), type: 'buy', asset: 'ETH', amount: 10, pricePerUnit: 10_000, totalDKK: 100_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 0.5, pricePerUnit: 150_000, totalDKK: 75_000 }),
    ];

    const entries = buildLedger(txs);

    const btcBalance = getAccountBalance(entries, 'BTC');
    const ethBalance = getAccountBalance(entries, 'ETH');

    expect(btcBalance).toBeCloseTo(0.5);
    expect(ethBalance).toBeCloseTo(10);
  });

  it('should create a single entry for fee type', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'f1', date: new Date('2024-01-01'), type: 'fee', asset: 'BNB', amount: 0.01, pricePerUnit: 2_000, totalDKK: 20 }),
    ];

    const entries = buildLedger(txs);

    expect(entries).toHaveLength(1);
    expect(entries[0].type).toBe('credit');
    expect(entries[0].asset).toBe('BNB');
    expect(entries[0].accountTo).toBe('fees:manual');
  });
});

describe('getAccountHistory', () => {
  it('should filter entries by account pattern', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-01-01'), type: 'buy', asset: 'ETH', amount: 10, pricePerUnit: 10_000, totalDKK: 100_000 }),
    ];

    const entries = buildLedger(txs);
    const btcHistory = getAccountHistory(entries, 'crypto:BTC');

    // Both debit and credit entries for BTC buy reference the BTC crypto account
    expect(btcHistory.length).toBeGreaterThanOrEqual(1);
    expect(btcHistory.every(e => e.accountFrom.includes('crypto:BTC') || e.accountTo.includes('crypto:BTC'))).toBe(true);
  });
});
