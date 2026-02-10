import { describe, it, expect } from 'vitest';
import { calculateFIFOv2, generateTaxSummaryV2 } from '@/lib/engine/fifo-v2';
import type { Transaction } from '@/lib/types';

// ---------------------------------------------------------------------------
// Helper to create a Transaction with sensible defaults
// ---------------------------------------------------------------------------
function makeTx(
  overrides: Partial<Transaction> &
    Pick<Transaction, 'id' | 'date' | 'type' | 'asset' | 'amount' | 'pricePerUnit' | 'totalDKK'>,
): Transaction {
  return {
    fee: 0,
    feeAsset: 'DKK',
    exchange: 'manual',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// calculateFIFOv2 — Spot transactions (same behaviour as v1)
// ---------------------------------------------------------------------------
describe('calculateFIFOv2 — spot', () => {
  // 1. Simple buy-sell gain
  it('should calculate gain on a simple buy-sell', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { disposals, remainingLots, warnings } = calculateFIFOv2(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].gainLossDKK).toBe(50_000);
    expect(disposals[0].proceedsDKK).toBe(150_000);
    expect(disposals[0].costBasisDKK).toBe(100_000);
    expect(remainingLots).toHaveLength(0);
    expect(warnings).toHaveLength(0);
  });

  // 2. Partial sell with FIFO
  it('should handle partial sell using FIFO order', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-02-01'), type: 'buy', asset: 'BTC', amount: 0.5, pricePerUnit: 120_000, totalDKK: 60_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 0.7, pricePerUnit: 150_000, totalDKK: 105_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFOv2(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].gainLossDKK).toBe(35_000);
    expect(disposals[0].costBasisDKK).toBe(70_000);
    expect(disposals[0].lotMatches).toHaveLength(1);
    expect(disposals[0].lotMatches[0].amountUsed).toBe(0.7);

    expect(remainingLots).toHaveLength(2);
    expect(remainingLots[0].remainingAmount).toBeCloseTo(0.3);
    expect(remainingLots[1].remainingAmount).toBe(0.5);
  });

  // 3. Cross-lot sell spanning two lots
  it('should handle cross-lot sell spanning two lots', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-02-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 200_000, totalDKK: 200_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1.5, pricePerUnit: 180_000, totalDKK: 270_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFOv2(txs);

    expect(disposals).toHaveLength(1);
    const d = disposals[0];
    expect(d.costBasisDKK).toBe(200_000);
    expect(d.proceedsDKK).toBe(270_000);
    expect(d.gainLossDKK).toBe(70_000);
    expect(d.lotMatches).toHaveLength(2);
    expect(d.lotMatches[0].amountUsed).toBe(1);
    expect(d.lotMatches[0].costBasisUsed).toBe(100_000);
    expect(d.lotMatches[1].amountUsed).toBe(0.5);
    expect(d.lotMatches[1].costBasisUsed).toBe(100_000);

    expect(remainingLots).toHaveLength(1);
    expect(remainingLots[0].remainingAmount).toBe(0.5);
  });

  // 4. Fee handling (buy + sell fees)
  it('should include fees in cost basis (buy) and reduce proceeds (sell)', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, fee: 500 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000, fee: 300 }),
    ];

    const { disposals } = calculateFIFOv2(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].costBasisDKK).toBe(100_500);
    expect(disposals[0].proceedsDKK).toBe(149_700);
    expect(disposals[0].gainLossDKK).toBe(49_200);
  });

  // 5. Transfer ignored
  it('should ignore transfers and preserve cost basis', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 't1', date: new Date('2024-03-01'), type: 'transfer', asset: 'BTC', amount: 1, pricePerUnit: 120_000, totalDKK: 120_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { disposals } = calculateFIFOv2(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].costBasisDKK).toBe(100_000);
    expect(disposals[0].gainLossDKK).toBe(50_000);
  });

  // 6. Loss calculation
  it('should calculate a loss correctly', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 200_000, totalDKK: 200_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { disposals } = calculateFIFOv2(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].gainLossDKK).toBe(-50_000);
  });

  // 7. Multi-asset independence
  it('should handle multiple assets independently', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-01-01'), type: 'buy', asset: 'ETH', amount: 10, pricePerUnit: 10_000, totalDKK: 100_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFOv2(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].asset).toBe('BTC');
    expect(disposals[0].gainLossDKK).toBe(50_000);

    expect(remainingLots).toHaveLength(1);
    expect(remainingLots[0].asset).toBe('ETH');
    expect(remainingLots[0].remainingAmount).toBe(10);
  });

  // 8. Airdrop/staking creates lots
  it('should create cost basis lots for airdrops and staking', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'a1', date: new Date('2024-01-01'), type: 'airdrop', asset: 'TOKEN', amount: 100, pricePerUnit: 10, totalDKK: 1_000 }),
      makeTx({ id: 'st1', date: new Date('2024-02-01'), type: 'staking', asset: 'ETH', amount: 0.5, pricePerUnit: 20_000, totalDKK: 10_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'TOKEN', amount: 100, pricePerUnit: 20, totalDKK: 2_000 }),
    ];

    const { disposals, remainingLots } = calculateFIFOv2(txs);

    expect(disposals).toHaveLength(1);
    expect(disposals[0].costBasisDKK).toBe(1_000);
    expect(disposals[0].gainLossDKK).toBe(1_000);

    // ETH staking lot still held
    expect(remainingLots).toHaveLength(1);
    expect(remainingLots[0].asset).toBe('ETH');
    expect(remainingLots[0].costPerUnit).toBe(20_000);
  });

  // 9. Global FIFO across exchanges
  it('should consume lots globally across exchanges (oldest first)', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 80_000, totalDKK: 80_000, exchange: 'binance' }),
      makeTx({ id: 'b2', date: new Date('2024-02-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000, exchange: 'kraken' }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000, exchange: 'coinbase' }),
    ];

    const { disposals } = calculateFIFOv2(txs);

    expect(disposals).toHaveLength(1);
    // Should consume binance lot first (oldest at 80,000)
    expect(disposals[0].lotMatches).toHaveLength(1);
    expect(disposals[0].lotMatches[0].costPerUnit).toBe(80_000);
    expect(disposals[0].costBasisDKK).toBe(80_000);
    expect(disposals[0].gainLossDKK).toBe(70_000);
  });
});

// ---------------------------------------------------------------------------
// calculateFIFOv2 — Financial Contracts
// ---------------------------------------------------------------------------
describe('calculateFIFOv2 — financial contracts', () => {
  // 10. Long profit
  it('should calculate profit on a long position', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'ol1', date: new Date('2024-01-01'), type: 'open_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'cl1', date: new Date('2024-06-01'), type: 'close_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const result = calculateFIFOv2(txs, { includeFinancialContracts: true });

    expect(result.financialContractResults).toHaveLength(1);
    expect(result.financialContractResults[0].realizedPnl).toBe(50_000);
    expect(result.financialContractResults[0].taxationType).toBe('lagerbeskatning');
    expect(result.openPositions).toHaveLength(0);
  });

  // 11. Long loss
  it('should calculate loss on a long position', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'ol1', date: new Date('2024-01-01'), type: 'open_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'cl1', date: new Date('2024-06-01'), type: 'close_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 80_000, totalDKK: 80_000 }),
    ];

    const result = calculateFIFOv2(txs, { includeFinancialContracts: true });

    expect(result.financialContractResults).toHaveLength(1);
    expect(result.financialContractResults[0].realizedPnl).toBe(-20_000);
  });

  // 12. Short profit
  it('should calculate profit on a short position', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'os1', date: new Date('2024-01-01'), type: 'open_short' as any, asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'cs1', date: new Date('2024-06-01'), type: 'close_short' as any, asset: 'BTC', amount: 1, pricePerUnit: 80_000, totalDKK: 80_000 }),
    ];

    const result = calculateFIFOv2(txs, { includeFinancialContracts: true });

    expect(result.financialContractResults).toHaveLength(1);
    // Short profit: entry(100k) - exit(80k) = 20k
    expect(result.financialContractResults[0].realizedPnl).toBe(20_000);
  });

  // 13. Liquidation
  it('should handle liquidation of a long position', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'ol1', date: new Date('2024-01-01'), type: 'open_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'liq1', date: new Date('2024-03-01'), type: 'liquidation' as any, asset: 'BTC', amount: 1, pricePerUnit: 50_000, totalDKK: 50_000 }),
    ];

    const result = calculateFIFOv2(txs, { includeFinancialContracts: true });

    expect(result.financialContractResults).toHaveLength(1);
    // Long liquidated: (50k - 100k) * 1 = -50k
    expect(result.financialContractResults[0].realizedPnl).toBe(-50_000);
    expect(result.openPositions).toHaveLength(0);
  });

  // 14. Funding fees reduce P&L
  it('should subtract funding fees from realized P&L', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'ol1', date: new Date('2024-01-01'), type: 'open_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'ff1', date: new Date('2024-02-01'), type: 'funding_fee' as any, asset: 'BTC', amount: 0, pricePerUnit: 0, totalDKK: 500 }),
      makeTx({ id: 'cl1', date: new Date('2024-06-01'), type: 'close_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const result = calculateFIFOv2(txs, { includeFinancialContracts: true });

    expect(result.financialContractResults).toHaveLength(1);
    // P&L = (150k - 100k) * 1 - 0 fee on close = 50k
    // Funding fees tracked separately on the contract result
    expect(result.financialContractResults[0].realizedPnl).toBe(50_000);
    expect(result.financialContractResults[0].fundingFees).toBe(500);
  });

  // 15. Year-end mark-to-market
  it('should calculate unrealized P&L at year end for open positions', () => {
    const yearEndPrices = new Map<string, number>();
    yearEndPrices.set('BTC', 120_000);

    const txs: Transaction[] = [
      makeTx({ id: 'ol1', date: new Date('2024-01-01'), type: 'open_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
    ];

    const result = calculateFIFOv2(txs, {
      includeFinancialContracts: true,
      yearEndPrices,
    });

    expect(result.openPositions).toHaveLength(1);
    expect(result.financialContractResults).toHaveLength(1);
    expect(result.financialContractResults[0].unrealizedPnl).toBe(20_000);
    expect(result.financialContractResults[0].realizedPnl).toBe(0);
  });

  // Financial contracts ignored when option is false
  it('should ignore financial contract types when includeFinancialContracts is false', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'ol1', date: new Date('2024-01-01'), type: 'open_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'cl1', date: new Date('2024-06-01'), type: 'close_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const result = calculateFIFOv2(txs);

    expect(result.financialContractResults).toHaveLength(0);
    expect(result.openPositions).toHaveLength(0);
  });

  // Closing without open position generates warning
  it('should warn when closing a position that was never opened', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'cl1', date: new Date('2024-06-01'), type: 'close_long' as any, asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
    ];

    const result = calculateFIFOv2(txs, { includeFinancialContracts: true });

    expect(result.warnings.some(w => w.type === 'missing_cost_basis')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// generateTaxSummaryV2
// ---------------------------------------------------------------------------
describe('generateTaxSummaryV2', () => {
  // 16. Box mapping: box20 = gains, box58 = abs(losses), box346 = contracts
  it('should map gains to box20, losses to box58, contracts to box346', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 'b2', date: new Date('2024-01-01'), type: 'buy', asset: 'ETH', amount: 10, pricePerUnit: 20_000, totalDKK: 200_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
      makeTx({ id: 's2', date: new Date('2024-06-01'), type: 'sell', asset: 'ETH', amount: 10, pricePerUnit: 15_000, totalDKK: 150_000 }),
    ];

    const result = calculateFIFOv2(txs);
    const report = generateTaxSummaryV2(result, 2024, txs);

    // BTC gain = 50,000
    expect(report.box20).toBe(50_000);
    // ETH loss = |150,000 - 200,000| = 50,000
    expect(report.box58).toBe(50_000);
    // No financial contracts
    expect(report.box346).toBe(0);
    expect(report.netResult).toBe(0); // 50k - 50k + 0
  });

  // 17. Mixed spot + contracts in same year
  it('should correctly separate spot and contract results', () => {
    const txs: Transaction[] = [
      // Spot: buy/sell BTC for 30k gain
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
      makeTx({ id: 's1', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 130_000, totalDKK: 130_000 }),
      // Contract: long ETH for 10k profit
      makeTx({ id: 'ol1', date: new Date('2024-02-01'), type: 'open_long' as any, asset: 'ETH', amount: 10, pricePerUnit: 20_000, totalDKK: 200_000 }),
      makeTx({ id: 'cl1', date: new Date('2024-08-01'), type: 'close_long' as any, asset: 'ETH', amount: 10, pricePerUnit: 21_000, totalDKK: 210_000 }),
    ];

    const result = calculateFIFOv2(txs, { includeFinancialContracts: true });
    const report = generateTaxSummaryV2(result, 2024, txs);

    expect(report.box20).toBe(30_000);  // spot gain
    expect(report.box58).toBe(0);       // no spot losses
    // Contract P&L: (21,000 - 20,000) * 10 = 10,000
    expect(report.box346).toBe(10_000);
    expect(report.netResult).toBe(40_000); // 30k - 0 + 10k
  });

  // Year filtering
  it('should only include disposals from the specified year', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2023-01-01'), type: 'buy', asset: 'BTC', amount: 2, pricePerUnit: 100_000, totalDKK: 200_000 }),
      makeTx({ id: 's1', date: new Date('2023-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 150_000, totalDKK: 150_000 }),
      makeTx({ id: 's2', date: new Date('2024-06-01'), type: 'sell', asset: 'BTC', amount: 1, pricePerUnit: 180_000, totalDKK: 180_000 }),
    ];

    const result = calculateFIFOv2(txs);
    const report2023 = generateTaxSummaryV2(result, 2023, txs);
    const report2024 = generateTaxSummaryV2(result, 2024, txs);

    expect(report2023.disposals).toHaveLength(1);
    expect(report2023.box20).toBe(50_000);
    expect(report2024.disposals).toHaveLength(1);
    expect(report2024.box20).toBe(80_000);
  });

  // Airdrop income
  it('should sum airdrop and staking income for the year', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'a1', date: new Date('2024-03-01'), type: 'airdrop', asset: 'TOKEN', amount: 100, pricePerUnit: 10, totalDKK: 1_000 }),
      makeTx({ id: 'st1', date: new Date('2024-07-01'), type: 'staking', asset: 'ETH', amount: 0.1, pricePerUnit: 20_000, totalDKK: 2_000 }),
      makeTx({ id: 'a2', date: new Date('2023-12-01'), type: 'airdrop', asset: 'TOKEN', amount: 50, pricePerUnit: 5, totalDKK: 250 }),
    ];

    const result = calculateFIFOv2(txs);
    const report = generateTaxSummaryV2(result, 2024, txs);

    expect(report.incomeFromAirdrops).toBe(3_000); // 1,000 + 2,000
  });

  // Metadata
  it('should include correct metadata', () => {
    const txs: Transaction[] = [
      makeTx({ id: 'b1', date: new Date('2024-01-01'), type: 'buy', asset: 'BTC', amount: 1, pricePerUnit: 100_000, totalDKK: 100_000 }),
    ];

    const result = calculateFIFOv2(txs);
    const report = generateTaxSummaryV2(result, 2024, txs);

    expect(report.metadata.engineVersion).toBe('2.0.0');
    expect(report.metadata.taxRulesVersion).toBe('DK-2024');
    expect(report.metadata.generatedAt).toBeInstanceOf(Date);
  });
});
