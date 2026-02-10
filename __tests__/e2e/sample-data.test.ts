import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parseCSV } from '@/lib/parsers';
import { calculateFIFO, generateTaxSummary } from '@/lib/engine';

describe('End-to-end: Sample CSV → FIFO → Tax Summary', () => {
  it('processes Coinbase sample data correctly', () => {
    const csv = readFileSync(
      join(__dirname, '../../public/samples/coinbase-2024.csv'),
      'utf-8'
    );

    const result = parseCSV(csv, 'coinbase-2024.csv');
    expect(result.exchange).toBe('coinbase');
    expect(result.transactions.length).toBe(15);

    // Verify transaction types are parsed correctly
    const types = result.transactions.map((t) => t.type);
    expect(types.filter((t) => t === 'buy').length).toBe(6);
    expect(types.filter((t) => t === 'sell').length).toBe(5);
    expect(types.filter((t) => t === 'transfer').length).toBe(2); // Send + Receive
    expect(types.filter((t) => t === 'airdrop').length).toBe(1); // Coinbase Earn
    expect(types.filter((t) => t === 'staking').length).toBe(1);

    // Run FIFO
    const { disposals, remainingLots, warnings } = calculateFIFO(result.transactions);

    // Should have 5 disposals (5 sell transactions)
    expect(disposals.length).toBe(5);

    // Verify first disposal: Sell 0.4 BTC at 340,000 DKK
    // Cost basis: 0.4 from first lot (bought at 290,000 + 1,450 fee / 0.5 = 292,900/BTC)
    const btcSell1 = disposals[0];
    expect(btcSell1.asset).toBe('BTC');
    expect(btcSell1.amountSold).toBe(0.4);
    expect(btcSell1.proceedsDKK).toBeCloseTo(136000 - 680, 1); // totalDKK - fee

    // Generate tax summary for 2024
    const summary = generateTaxSummary(disposals, remainingLots, 2024, result.transactions);
    expect(summary.year).toBe(2024);
    expect(summary.disposals.length).toBe(5);

    // Gains and losses should be separated (asymmetric taxation)
    expect(summary.totalGains).toBeGreaterThan(0);
    // totalLosses should be 0 or negative
    expect(summary.totalLosses).toBeLessThanOrEqual(0);

    // Net result should equal gains + losses
    expect(summary.netResult).toBeCloseTo(summary.totalGains + summary.totalLosses, 2);

    // Should have remaining lots (not everything was sold)
    expect(remainingLots.length).toBeGreaterThan(0);

    // Airdrop income should be tracked
    expect(summary.incomeFromAirdrops).toBeGreaterThan(0);
  });

  it('processes Binance trade sample data correctly', () => {
    const csv = readFileSync(
      join(__dirname, '../../public/samples/binance-trades-2024.csv'),
      'utf-8'
    );

    const result = parseCSV(csv, 'binance-trades-2024.csv');
    expect(result.exchange).toBe('binance');
    expect(result.transactions.length).toBe(13);

    const { disposals } = calculateFIFO(result.transactions);
    // 6 sell transactions in the Binance sample
    expect(disposals.length).toBe(6);

    const summary = generateTaxSummary(disposals, [], 2024, result.transactions);
    expect(summary.disposals.length).toBe(6);
  });

  it('processes Kraken trade sample data correctly', () => {
    const csv = readFileSync(
      join(__dirname, '../../public/samples/kraken-trades-2024.csv'),
      'utf-8'
    );

    const result = parseCSV(csv, 'kraken-trades-2024.csv');
    expect(result.exchange).toBe('kraken');
    expect(result.transactions.length).toBe(12);

    const { disposals } = calculateFIFO(result.transactions);
    // 6 sell transactions in the Kraken sample
    expect(disposals.length).toBe(6);

    const summary = generateTaxSummary(disposals, [], 2024, result.transactions);
    expect(summary.disposals.length).toBe(6);
  });

  it('correctly applies FIFO order across multiple buys', () => {
    const csv = readFileSync(
      join(__dirname, '../../public/samples/coinbase-2024.csv'),
      'utf-8'
    );

    const result = parseCSV(csv);
    const { disposals } = calculateFIFO(result.transactions);

    // First BTC disposal should consume from the first BTC lot (Jan 10 buy)
    const firstBtcDisposal = disposals.find((d) => d.asset === 'BTC');
    expect(firstBtcDisposal).toBeDefined();
    expect(firstBtcDisposal!.lotMatches.length).toBeGreaterThan(0);

    // First lot match should be from earliest buy
    const firstLot = firstBtcDisposal!.lotMatches[0];
    expect(firstLot.lotDate.getTime()).toBeLessThan(firstBtcDisposal!.date.getTime());
  });
});
