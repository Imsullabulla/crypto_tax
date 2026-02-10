import { describe, it, expect } from 'vitest';
import { validateTransactions } from '@/lib/engine/validator';
import type { Transaction } from '@/lib/types';

function makeTx(overrides: Partial<Transaction> & Pick<Transaction, 'id' | 'date' | 'type' | 'asset' | 'amount' | 'pricePerUnit' | 'totalDKK'>): Transaction {
  return {
    fee: 0,
    feeAsset: 'DKK',
    exchange: 'manual',
    ...overrides,
  };
}

describe('validateTransactions', () => {
  it('should detect negative balance', () => {
    const txs: Transaction[] = [
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const issues = validateTransactions(txs);

    const negativeBalance = issues.find(i => i.type === 'negative_balance');
    expect(negativeBalance).toBeDefined();
    expect(negativeBalance!.severity).toBe('error');
    expect(negativeBalance!.transactionIds).toContain('s1');
  });

  it('should detect orphaned withdrawal', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'w1', date: new Date('2024-01-01'), type: 'withdrawal', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
    ];

    const issues = validateTransactions(txs);

    const orphaned = issues.find(i => i.type === 'orphaned_transfer' && i.transactionIds.includes('w1'));
    expect(orphaned).toBeDefined();
    expect(orphaned!.severity).toBe('warning');
    expect(orphaned!.message).toContain('Withdrawal');
  });

  it('should detect orphaned deposit', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'd1', date: new Date('2024-01-01'), type: 'deposit', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'binance' }),
    ];

    const issues = validateTransactions(txs);

    const orphaned = issues.find(i => i.type === 'orphaned_transfer' && i.transactionIds.includes('d1'));
    expect(orphaned).toBeDefined();
    expect(orphaned!.message).toContain('Deposit');
  });

  it('should detect duplicate transactions', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01T10:00:00Z'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-01-01T10:00:00Z'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
    ];

    const issues = validateTransactions(txs);

    const dupe = issues.find(i => i.type === 'duplicate');
    expect(dupe).toBeDefined();
    expect(dupe!.transactionIds).toContain('b1');
    expect(dupe!.transactionIds).toContain('b2');
  });

  it('should detect missing prices', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 0, totalDKK: 0 }),
    ];

    const issues = validateTransactions(txs);

    const missingPrice = issues.find(i => i.type === 'missing_price');
    expect(missingPrice).toBeDefined();
    expect(missingPrice!.transactionIds).toContain('b1');
  });

  it('should detect suspicious pattern (10x average)', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 0.01, pricePerUnit: 100_000, totalDKK: 1_000 }),
      makeTx({ id: 'b2', date: new Date('2024-02-01'), type: 'buy', asset: 'BTC', amount: 0.01, pricePerUnit: 100_000, totalDKK: 1_000 }),
      makeTx({ id: 'b3', date: new Date('2024-03-01'), type: 'buy', asset: 'BTC', amount: 0.01, pricePerUnit: 100_000, totalDKK: 1_000 }),
      // This one is 100x the others => average is (1000+1000+1000+100000)/4 = 25750, and 100000 > 25750*10? No.
      // We need something that triggers. Average = (1000*3 + X) / 4. For X > avg*10:
      // With 3 normal + 1 huge: avg = (3000 + 500_000)/4 = 125_750. Is 500_000 > 125_750*10? No (1_257_500).
      // Actually, the check is per-transaction: tx.totalDKK > avg * 10.
      // avg includes the suspicious tx itself. So with 3x1000 + 1x50000: avg = 13_250. 50000 > 132_500? No.
      // Let's do 3x100 + 1x50000: avg = 12_575. 50000 > 125_750? No.
      // We need: tx.totalDKK > avg * 10, avg includes tx.
      // With n txs of value v and 1 tx of value X: avg = (n*v + X)/(n+1).
      // X > 10 * (n*v + X)/(n+1) => X*(n+1) > 10*n*v + 10*X => X*(n+1-10) > 10*n*v => X*(n-9) > 10*n*v
      // For n=3: X*(-6) > 30v => impossible with positive values.
      // For n=10: X*1 > 100v => X > 100v. If v=1000, X > 100_000.
      // For n=20: X*11 > 200v => X > 200v/11 ≈ 18.2v. If v=1000, X > 18_182.
      // Let's use enough small transactions:
    ];

    // Reset with enough transactions
    const txs2: Transaction[] = [];
    for (let i = 0; i < 20; i++) {
      txs2.push(makeTx({
        id: `b${i}`,
        date: new Date(`2024-01-${String(i + 1).padStart(2, '0')}`),
        type: 'buy',
        asset: 'BTC',
        amount: 0.01,
        pricePerUnit: 100_000,
        totalDKK: 1_000,
      }));
    }
    // Add one huge transaction
    txs2.push(makeTx({
      id: 'bhuge',
      date: new Date('2024-02-15'),
      type: 'buy',
      asset: 'BTC',
      amount: 10,
      pricePerUnit: 100_000,
      totalDKK: 1_000_000,
    }));

    const issues = validateTransactions(txs2);

    const suspicious = issues.find(i => i.type === 'suspicious_pattern');
    expect(suspicious).toBeDefined();
    expect(suspicious!.severity).toBe('info');
    expect(suspicious!.transactionIds).toContain('bhuge');
  });

  it('should return empty array for clean data', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 0.5, pricePerUnit: 150_000, totalDKK: 75_000 }),
    ];

    const issues = validateTransactions(txs);

    expect(issues).toHaveLength(0);
  });

  it('should detect multiple issues from different checks', () => {
    const txs: Transaction[] = [
      // Negative balance (sell without buy)
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
      // Missing price
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'ETH', amount: 10, pricePerUnit: 0, totalDKK: 0 }),
      // Orphaned withdrawal
      makeTx({ id: 'w1', date: new Date('2024-03-01'), type: 'withdrawal', asset: 'SOL', amount: 5, pricePerUnit: 500, totalDKK: 2_500, exchange: 'kraken' }),
    ];

    const issues = validateTransactions(txs);

    const types = issues.map(i => i.type);
    expect(types).toContain('negative_balance');
    expect(types).toContain('missing_price');
    expect(types).toContain('orphaned_transfer');
    expect(issues.length).toBeGreaterThanOrEqual(3);
  });
});
