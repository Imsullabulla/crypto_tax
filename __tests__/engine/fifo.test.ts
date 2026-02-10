import { describe, it, expect } from 'vitest';
import { calculateFIFO, generateTaxSummary } from '@/lib/engine/fifo';
import type { Transaction } from '@/lib/types';

// ---------------------------------------------------------------------------
// Helper to create a Transaction with sensible defaults
// ---------------------------------------------------------------------------
function makeTx(overrides: Partial<Transaction> & Pick<Transaction, 'id' | 'date' | 'type' | 'asset' | 'amount' | 'pricePerUnit' | 'totalDKK'>): Transaction {
  return {
    fee: 0,
    feeAsset: 'DKK',
    exchange: 'manual',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// calculateFIFO
// ---------------------------------------------------------------------------
describe('calculateFIFO', () => {
  // 1. Simple buy-sell
  it('should calculate gain on a simple buy-sell', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { disposals, remainingLots, warnings } = calculateFIFO(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].gainLossDKK).toBe(50_000);
    expect(disposals[0].proceedsDKK).toBe(150_000);
    expect(disposals[0].costBasisDKK).toBe(100_000);
    expect(remainingLots).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  // 2. Partial sell — FIFO consumes from first lot only
  it('should handle partial sell using FIFO order', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-02-01'), type: 'buy', asset: 'BTC', amount: 0.5, pricePerUnit: 120_000, totalDKK: 60_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 0.7, pricePerUnit: 150_000, totalDKK: 105_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFO(txs);

    expect(disposals).toHaveLength(1);
    // All 0.7 BTC comes from first lot at 100,000 DKK/BTC
    // gain = 0.7 * 150,000 - 0.7 * 100,000 = 105,000 - 70,000 = 35,000
    expect(disposals[0].gainLossDKK).toBe(35_000);
    expect(disposals[0].costBasisDKK).toBe(70_000);
    expect(disposals[0].lotMatches).toHaveLength(1);
    expect(disposals[0].lotMatches[0].amountUsed).toBe(0.7);

    // Remaining: 0.3 BTC from lot 1 + 0.5 BTC from lot 2
    expect(remainingLots).toHaveLength(2);
    expect(remainingLots[0].remainingAmount).toBeCloseTo(0.3);
    expect(remainingLots[1].remainingAmount).toBe(0.5);
  });

  // 3. Cross-lot sell — spans two lots
  it('should handle cross-lot sell spanning two lots', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-02-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 200_000, totalDKK: 200_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1.5, pricePerUnit: 180_000, totalDKK: 270_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFO(txs);

    expect(disposals).toHaveLength(1);
    const d = disposals[0];

    // Lot 1: 1 BTC at 100,000 → proceeds portion = 1 * 180,000 = 180,000, cost = 100,000 → gain = 80,000
    // Lot 2: 0.5 BTC at 200,000 → proceeds portion = 0.5 * 180,000 = 90,000, cost = 100,000 → gain = -10,000
    // Total cost basis = 100,000 + 100,000 = 200,000
    // Total proceeds = 270,000
    // Total gain = 270,000 - 200,000 = 70,000
    expect(d.costBasisDKK).toBe(200_000);
    expect(d.proceedsDKK).toBe(270_000);
    expect(d.gainLossDKK).toBe(70_000);

    expect(d.lotMatches).toHaveLength(2);
    expect(d.lotMatches[0].amountUsed).toBe(1);
    expect(d.lotMatches[0].costBasisUsed).toBe(100_000);
    expect(d.lotMatches[1].amountUsed).toBe(0.5);
    expect(d.lotMatches[1].costBasisUsed).toBe(100_000);

    // Remaining: 0.5 BTC from lot 2
    expect(remainingLots).toHaveLength(1);
    expect(remainingLots[0].remainingAmount).toBe(0.5);
  });

  // 4. With fees
  it('should include fees in cost basis (buy) and reduce proceeds (sell)', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, fee: 500 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000, fee: 300 }),
    ];

    const { disposals } = calculateFIFO(txs);

    expect(disposals).toHaveLength(1);
    // Cost basis = 100,000 + 500 = 100,500
    // Proceeds = 150,000 - 300 = 149,700
    // Gain = 149,700 - 100,500 = 49,200
    expect(disposals[0].costBasisDKK).toBe(100_500);
    expect(disposals[0].proceedsDKK).toBe(149_700);
    expect(disposals[0].gainLossDKK).toBe(49_200);
  });

  // 5. Transfer is ignored — cost basis preserved
  it('should ignore transfers and preserve cost basis', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 't1', date: new Date('2024-03-01'), type: 'transfer', asset: 'BTC', amount: 1, pricePerUnit: 120_000, totalDKK: 120_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { disposals } = calculateFIFO(txs);

    expect(disposals).toHaveLength(1);
    // Transfer is NOT a disposal. Cost basis from original buy = 100,000.
    expect(disposals[0].costBasisDKK).toBe(100_000);
    expect(disposals[0].gainLossDKK).toBe(50_000);
  });

  // 6. Loss scenario
  it('should calculate a loss correctly', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 200_000, totalDKK: 200_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { disposals } = calculateFIFO(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].gainLossDKK).toBe(-50_000);
  });

  // 7. Multiple assets — independent lot pools
  it('should handle multiple assets independently', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-01-01'), type: 'buy', asset: 'ETH', amount: 10, pricePerUnit: 10_000, totalDKK: 100_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFO(txs);

    // Only BTC sold
    expect(disposals).toHaveLength(1);
    expect(disposals[0].asset).toBe('BTC');
    expect(disposals[0].gainLossDKK).toBe(50_000);

    // ETH lot remains
    expect(remainingLots).toHaveLength(1);
    expect(remainingLots[0].asset).toBe('ETH');
    expect(remainingLots[0].remainingAmount).toBe(10);
  });

  // 8. Airdrop creates lot at market value
  it('should create a cost basis lot for airdrops at market value', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'a1', date: new Date('2024-01-01'), type: 'airdrop', asset: 'TOKEN', amount: 100, pricePerUnit: 10, totalDKK: 1_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'TOKEN', amount: 100, pricePerUnit: 20, totalDKK: 2_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFO(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].costBasisDKK).toBe(1_000);
    expect(disposals[0].proceedsDKK).toBe(2_000);
    expect(disposals[0].gainLossDKK).toBe(1_000);
    expect(remainingLots).toHaveLength(0);
  });

  // Staking creates lot similarly
  it('should create a cost basis lot for staking rewards', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'st1', date: new Date('2024-01-01'), type: 'staking', asset: 'ETH', amount: 0.5, pricePerUnit: 20_000, totalDKK: 10_000 }),
    ];

    const { remainingLots } = calculateFIFO(txs);

    expect(remainingLots).toHaveLength(1);
    expect(remainingLots[0].costPerUnit).toBe(20_000);
    expect(remainingLots[0].totalCost).toBe(10_000);
  });

  // Warning: selling more than owned
  it('should warn when selling more than available balance', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 0.5, pricePerUnit: 100_000, totalDKK: 50_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { warnings } = calculateFIFO(txs);

    expect(warnings.some((w) => w.type === 'negative_balance')).toBe(true);
  });

  // Warning: zero price
  it('should warn on missing price data (price = 0)', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 0, totalDKK: 0 }),
    ];

    const { warnings } = calculateFIFO(txs);

    expect(warnings.some((w) => w.type === 'missing_price')).toBe(true);
  });

  // Unique IDs
  it('should generate unique IDs for lots and disposals', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-02-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 110_000, totalDKK: 110_000 }),
      makeTx({ id: 's1', date: new Date('2024-03-01'), type: 'sell', asset: 'BTC', amount: 0.5, pricePerUnit: 120_000, totalDKK: 60_000 }),
      makeTx({ id: 's2', date: new Date('2024-04-01'), type: 'sell', asset: 'BTC', amount: 0.5, pricePerUnit: 130_000, totalDKK: 65_000 }),
    ];

    const { disposals } = calculateFIFO(txs);

    const disposalIds = disposals.map((d) => d.id);
    expect(new Set(disposalIds).size).toBe(disposalIds.length);
  });

  // Transactions are sorted by date internally
  it('should sort transactions by date regardless of input order', () => {
    const txs: Transaction[] = [
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
    ];

    const { disposals, warnings } = calculateFIFO(txs);

    // Should work despite sell appearing before buy in input
    expect(disposals).toHaveLength(1);
    expect(disposals[0].gainLossDKK).toBe(50_000);
    expect(warnings.filter((w) => w.type === 'negative_balance')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// generateTaxSummary
// ---------------------------------------------------------------------------
describe('generateTaxSummary', () => {
  // 9. Year filtering
  it('should only include disposals from the specified year', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2023-01-01'), type: 'buy', asset: 'BTC', amount: 2, pricePerUnit: 100_000, totalDKK: 200_000 }),
      makeTx({ id: 's1', date: new Date('2023-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
      makeTx({ id: 's2', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 180_000, totalDKK: 180_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFO(txs);

    const summary2023 = generateTaxSummary(disposals, remainingLots, 2023, txs);

    expect(summary2023.disposals).toHaveLength(1);
    expect(summary2023.totalGains).toBe(50_000); // 150,000 - 100,000
    expect(summary2023.totalLosses).toBe(0);
    expect(summary2023.year).toBe(2023);

    const summary2024 = generateTaxSummary(disposals, remainingLots, 2024, txs);

    expect(summary2024.disposals).toHaveLength(1);
    expect(summary2024.totalGains).toBe(80_000); // 180,000 - 100,000
    expect(summary2024.totalLosses).toBe(0);
  });

  // Asymmetric gains and losses
  it('should separate gains (Rubrik 38) and losses (Rubrik 66)', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-01-01'), type: 'buy', asset: 'ETH', amount: 10, pricePerUnit: 20_000, totalDKK: 200_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
      makeTx({ id: 's2', date: new Date('2024-06-01'), type: 'sell', asset: 'ETH', amount: 10, pricePerUnit: 15_000, totalDKK: 150_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFO(txs);
    const summary = generateTaxSummary(disposals, remainingLots, 2024, txs);

    // BTC gain = 150,000 - 100,000 = 50,000
    // ETH loss = 150,000 - 200,000 = -50,000
    expect(summary.totalGains).toBe(50_000);
    expect(summary.totalLosses).toBe(-50_000);
    expect(summary.netResult).toBe(0);
  });

  // Airdrop income
  it('should sum airdrop and staking income for the year', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'a1', date: new Date('2024-03-01'), type: 'airdrop', asset: 'TOKEN', amount: 100, pricePerUnit: 10, totalDKK: 1_000 }),
      makeTx({ id: 'st1', date: new Date('2024-07-01'), type: 'staking', asset: 'ETH', amount: 0.1, pricePerUnit: 20_000, totalDKK: 2_000 }),
      makeTx({ id: 'a2', date: new Date('2023-12-01'), type: 'airdrop', asset: 'TOKEN', amount: 50, pricePerUnit: 5, totalDKK: 250 }),
    ];

    const { disposals, remainingLots } = calculateFIFO(txs);
    const summary = generateTaxSummary(disposals, remainingLots, 2024, txs);

    expect(summary.incomeFromAirdrops).toBe(3_000); // 1,000 + 2,000
  });

  // Transaction count
  it('should count transactions for the specified year', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2023-06-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 110_000, totalDKK: 110_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFO(txs);
    const summary = generateTaxSummary(disposals, remainingLots, 2024, txs);

    expect(summary.transactionCount).toBe(2); // only 2024 transactions
  });
});
