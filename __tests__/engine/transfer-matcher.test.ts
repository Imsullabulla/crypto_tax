import { describe, it, expect } from 'vitest';
import { matchTransfers, filterMatchedTransfers } from '@/lib/engine/transfer-matcher';
import type { Transaction } from '@/lib/types';

function makeTx(overrides: Partial<Transaction> & Pick<Transaction, 'id' | 'date' | 'type' | 'asset' | 'amount' | 'pricePerUnit' | 'totalDKK'>): Transaction {
  return {
    fee: 0,
    feeAsset: 'DKK',
    exchange: 'manual',
    ...overrides,
  };
}

describe('matchTransfers', () => {
  it('should match an exact withdrawal+deposit within time window', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-01-01T10:00:00Z'), type: 'withdrawal', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 'd1', date: new Date('2024-01-01T10:30:00Z'), type: 'deposit', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'binance' }),
    ];

    const matches = matchTransfers(txs);

    expect(matches).toHaveLength(1);
    expect(matches[0].withdrawalTxId).toBe('w1');
    expect(matches[0].depositTxId).toBe('d1');
    expect(matches[0].asset).toBe('BTC');
    expect(matches[0].status).toBe('matched');
  });

  it('should match within amount tolerance', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-01-01T10:00:00Z'), type: 'withdrawal', asset: 'BTC', amount: 1.0, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 'd1', date: new Date('2024-01-01T10:30:00Z'), type: 'deposit', asset: 'BTC', amount: 0.9995, pricePerUnit: 100_000, totalDKK: 99_950, exchange: 'binance' }),
    ];

    const matches = matchTransfers(txs);

    expect(matches).toHaveLength(1);
    expect(matches[0].confidence).toBeLessThan(1.0);
    expect(matches[0].confidence).toBeGreaterThan(0.5);
  });

  it('should not match outside time window', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-01-01T10:00:00Z'), type: 'withdrawal', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 'd1', date: new Date('2024-01-01T15:00:00Z'), type: 'deposit', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'binance' }),
    ];

    // 5 hours apart, default window is 2 hours
    const matches = matchTransfers(txs);

    expect(matches).toHaveLength(0);
  });

  it('should not match outside amount tolerance', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-01-01T10:00:00Z'), type: 'withdrawal', asset: 'BTC', amount: 1.0, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 'd1', date: new Date('2024-01-01T10:30:00Z'), type: 'deposit', asset: 'BTC', amount: 0.99, pricePerUnit: 100_000, totalDKK: 99_000, exchange: 'binance' }),
    ];

    // 1% difference > 0.1% default tolerance
    const matches = matchTransfers(txs);

    expect(matches).toHaveLength(0);
  });

  it('should pick best confidence when multiple deposits match', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-01-01T10:00:00Z'), type: 'withdrawal', asset: 'BTC', amount: 1.0, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 'd1', date: new Date('2024-01-01T11:50:00Z'), type: 'deposit', asset: 'BTC', amount: 1.0, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'binance' }),
      makeTx({ id: 'd2', date: new Date('2024-01-01T10:05:00Z'), type: 'deposit', asset: 'BTC', amount: 1.0, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'coinbase' }),
    ];

    const matches = matchTransfers(txs);

    expect(matches).toHaveLength(1);
    // d2 is closer in time, so should have higher confidence
    expect(matches[0].depositTxId).toBe('d2');
  });

  it('should not match different assets', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-01-01T10:00:00Z'), type: 'withdrawal', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 'd1', date: new Date('2024-01-01T10:30:00Z'), type: 'deposit', asset: 'ETH', amount: 1, pricePerUnit: 20_000, totalDKK: 20_000, exchange: 'binance' }),
    ];

    const matches = matchTransfers(txs);

    expect(matches).toHaveLength(0);
  });

  it('should give exact match confidence close to 1.0', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-01-01T10:00:00Z'), type: 'withdrawal', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 'd1', date: new Date('2024-01-01T10:00:01Z'), type: 'deposit', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'binance' }),
    ];

    const matches = matchTransfers(txs);

    expect(matches).toHaveLength(1);
    // Exact amount match with very close time => confidence very close to 1.0
    expect(matches[0].confidence).toBeGreaterThanOrEqual(0.99);
  });

  it('should respect custom time window option', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-01-01T10:00:00Z'), type: 'withdrawal', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 'd1', date: new Date('2024-01-01T15:00:00Z'), type: 'deposit', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'binance' }),
    ];

    // 5 hours apart, extend window to 6 hours
    const matches = matchTransfers(txs, { timeWindowMs: 6 * 60 * 60 * 1000 });

    expect(matches).toHaveLength(1);
  });
});

describe('filterMatchedTransfers', () => {
  it('should collapse matched pairs into transfer transactions', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'w1', date: new Date('2024-02-01T10:00:00Z'), type: 'withdrawal', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 'd1', date: new Date('2024-02-01T10:30:00Z'), type: 'deposit', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'binance' }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const matches = matchTransfers(txs);
    const filtered = filterMatchedTransfers(txs, matches);

    // Original 4 txs: buy, withdrawal, deposit, sell
    // After filtering: buy, transfer (from withdrawal), sell = 3
    expect(filtered).toHaveLength(3);

    const transfer = filtered.find(tx => tx.type === 'transfer');
    expect(transfer).toBeDefined();
    expect(transfer!.id).toBe('w1');
    expect(transfer!.notes).toContain('Matched transfer');

    // The deposit should be removed
    expect(filtered.find(tx => tx.id === 'd1')).toBeUndefined();
  });
});
