import { describe, it, expect } from 'vitest';
import { parseCSV, binanceParser, krakenParser, coinbaseParser } from '@/lib/parsers';

// ---------------------------------------------------------------------------
// Sample CSV data
// ---------------------------------------------------------------------------

const BINANCE_LEDGER_CSV = `User_ID,UTC_Time,Account,Operation,Coin,Change,Remark
123456,2023-01-10 09:00:00,Spot,Deposit,USDT,500.00000000,
123456,2023-01-11 10:30:00,Spot,Buy,BTC,0.02500000,
123456,2023-01-11 10:30:00,Spot,Sell,USDT,-450.00000000,
123456,2023-01-15 14:00:00,Spot,Fee,BNB,-0.00100000,
123456,2023-02-01 08:15:00,Spot,Withdrawal,BTC,-0.01000000,
123456,2023-03-10 12:00:00,Spot,Staking Rewards,ETH,0.00500000,`;

const BINANCE_TRADE_CSV = `Date(UTC),OrderNo,Pair,Type,Order Price,Order Amount,AvgTrading Price,Filled,Total,status
2023-01-11 10:30:00,ABC123,BTCUSDT,BUY,18000.00,0.025,18000.00,0.025,450.00,Filled
2023-01-20 15:45:00,ABC124,ETHUSDT,BUY,1200.00,1.5,1200.00,1.5,1800.00,Filled
2023-02-05 09:00:00,ABC125,BTCUSDT,SELL,21000.00,0.01,21000.00,0.01,210.00,Filled
2023-02-10 11:30:00,ABC126,SOLUSDT,BUY,24.50,10,24.50,10,245.00,Filled
2023-02-15 14:00:00,ABC127,ETHUSDT,SELL,1350.00,0.5,1350.00,0.5,675.00,Filled
2023-03-01 08:00:00,ABC128,XRPUSDT,BUY,0.38,500,0.38,500,190.00,Canceled`;

const KRAKEN_LEDGER_CSV = `txid,refid,time,type,subtype,aclass,asset,amount,fee,balance
L001,R001,2023-01-10 09:00:00.0000,deposit,,currency,ZUSD,5000.00,0.00,5000.00
L002,R002,2023-01-12 10:30:00.0000,buy,,currency,XXBT,0.15000000,0.00000000,0.15000000
L003,R003,2023-01-12 10:30:00.0000,sell,,currency,ZUSD,-2700.00,0.50,2299.50
L004,R004,2023-01-20 14:00:00.0000,withdrawal,,currency,XXBT,-0.05000000,0.00050000,0.09950000
L005,R005,2023-02-15 08:15:00.0000,staking,,currency,XETH,0.01000000,0.00000000,0.01000000
L006,R006,2023-03-01 12:00:00.0000,buy,,currency,XETH,2.00000000,0.00000000,2.01000000`;

const KRAKEN_TRADE_CSV = `txid,ordertxid,pair,time,type,ordertype,price,cost,fee,vol,margin,misc,ledgers
T001,O001,XXBTZUSD,2023-01-12 10:30:00.0000,buy,limit,18000.00,2700.00,0.50,0.15,0,,L002 L003
T002,O002,XETHZUSD,2023-02-01 09:15:00.0000,buy,market,1500.00,3000.00,1.20,2.0,0,,L010 L011
T003,O003,XXBTZUSD,2023-02-10 14:30:00.0000,sell,limit,22000.00,1100.00,0.45,0.05,0,,L012 L013
T004,O004,XETHZEUR,2023-02-20 11:00:00.0000,sell,market,1400.00,2800.00,0.90,2.0,0,,L014 L015
T005,O005,SOLUSD,2023-03-05 16:00:00.0000,buy,market,23.50,235.00,0.10,10.0,0,,L020 L021`;

const COINBASE_CSV = `Timestamp,Transaction Type,Asset,Quantity Transacted,Spot Price Currency,Spot Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes
2023-01-10T09:00:00Z,Buy,BTC,0.025,USD,18000.00,450.00,458.50,8.50,Bought 0.025 BTC
2023-01-15T12:30:00Z,Buy,ETH,2.0,USD,1300.00,2600.00,2639.00,39.00,Bought 2 ETH
2023-02-01T14:00:00Z,Sell,BTC,0.01,USD,21500.00,215.00,212.50,2.50,Sold 0.01 BTC
2023-02-10T08:00:00Z,Send,ETH,0.5,USD,1400.00,700.00,700.00,0.00,Sent to external wallet
2023-02-20T16:30:00Z,Receive,BTC,0.005,USD,22000.00,110.00,110.00,0.00,Received from external wallet
2023-03-01T10:00:00Z,Staking Income,ETH,0.008,USD,1600.00,12.80,12.80,0.00,Staking reward
2023-03-10T11:00:00Z,Coinbase Earn,GRT,10.0,USD,0.15,1.50,1.50,0.00,Learning reward`;

const COINBASE_WITH_METADATA_CSV = `You can use this transaction report to inform your self-reported tax return.
Note: Coinbase reports include all transactions.

Timestamp,Transaction Type,Asset,Quantity Transacted,Spot Price Currency,Spot Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes
2023-01-10T09:00:00Z,Buy,BTC,0.025,USD,18000.00,450.00,458.50,8.50,Bought 0.025 BTC
2023-02-01T14:00:00Z,Sell,BTC,0.01,USD,21500.00,215.00,212.50,2.50,Sold 0.01 BTC`;

// ---------------------------------------------------------------------------
// Binance Parser Tests
// ---------------------------------------------------------------------------

describe('Binance Parser', () => {
  describe('detect', () => {
    it('detects ledger headers', () => {
      const headers = ['User_ID', 'UTC_Time', 'Account', 'Operation', 'Coin', 'Change', 'Remark'];
      expect(binanceParser.detect(headers)).toBe(true);
    });

    it('detects trade headers', () => {
      const headers = ['Date(UTC)', 'OrderNo', 'Pair', 'Type', 'Order Price', 'Order Amount', 'AvgTrading Price', 'Filled', 'Total'];
      expect(binanceParser.detect(headers)).toBe(true);
    });

    it('rejects non-Binance headers', () => {
      const headers = ['Timestamp', 'Transaction Type', 'Asset'];
      expect(binanceParser.detect(headers)).toBe(false);
    });
  });

  describe('parse ledger', () => {
    it('parses all rows correctly', () => {
      const result = binanceParser.parse(BINANCE_LEDGER_CSV);
      expect(result.exchange).toBe('binance');
      expect(result.rowsParsed).toBe(6);
      expect(result.rowsSkipped).toBe(0);
    });

    it('maps operations to correct types', () => {
      const result = binanceParser.parse(BINANCE_LEDGER_CSV);
      const types = result.transactions.map(t => t.type);
      expect(types).toEqual(['deposit', 'buy', 'sell', 'fee', 'withdrawal', 'staking']);
    });

    it('normalizes asset names to uppercase', () => {
      const result = binanceParser.parse(BINANCE_LEDGER_CSV);
      result.transactions.forEach(t => {
        expect(t.asset).toBe(t.asset.toUpperCase());
      });
    });

    it('parses amounts as positive numbers', () => {
      const result = binanceParser.parse(BINANCE_LEDGER_CSV);
      result.transactions.forEach(t => {
        expect(t.amount).toBeGreaterThan(0);
      });
    });

    it('generates unique IDs with binance prefix', () => {
      const result = binanceParser.parse(BINANCE_LEDGER_CSV);
      const ids = result.transactions.map(t => t.id);
      ids.forEach(id => expect(id).toMatch(/^binance-/));
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('generates missing_price warnings for ledger entries', () => {
      const result = binanceParser.parse(BINANCE_LEDGER_CSV);
      const priceWarnings = result.warnings.filter(w => w.type === 'missing_price');
      expect(priceWarnings.length).toBe(6);
    });

    it('preserves raw data for audit trail', () => {
      const result = binanceParser.parse(BINANCE_LEDGER_CSV);
      result.transactions.forEach(t => {
        expect(t.rawData).toBeDefined();
        expect(t.rawData!['Coin']).toBeDefined();
      });
    });
  });

  describe('parse trades', () => {
    it('parses filled trades and skips canceled', () => {
      const result = binanceParser.parse(BINANCE_TRADE_CSV);
      expect(result.rowsParsed).toBe(5);
      expect(result.rowsSkipped).toBe(1);
    });

    it('maps BUY/SELL types correctly', () => {
      const result = binanceParser.parse(BINANCE_TRADE_CSV);
      expect(result.transactions[0].type).toBe('buy');
      expect(result.transactions[2].type).toBe('sell');
    });

    it('extracts base asset from trading pair', () => {
      const result = binanceParser.parse(BINANCE_TRADE_CSV);
      expect(result.transactions[0].asset).toBe('BTC');
      expect(result.transactions[1].asset).toBe('ETH');
      expect(result.transactions[3].asset).toBe('SOL');
    });

    it('uses AvgTrading Price as pricePerUnit', () => {
      const result = binanceParser.parse(BINANCE_TRADE_CSV);
      expect(result.transactions[0].pricePerUnit).toBe(18000);
      expect(result.transactions[0].totalDKK).toBe(450);
    });
  });
});

// ---------------------------------------------------------------------------
// Kraken Parser Tests
// ---------------------------------------------------------------------------

describe('Kraken Parser', () => {
  describe('detect', () => {
    it('detects ledger headers', () => {
      const headers = ['txid', 'refid', 'time', 'type', 'subtype', 'aclass', 'asset', 'amount', 'fee', 'balance'];
      expect(krakenParser.detect(headers)).toBe(true);
    });

    it('detects trade headers', () => {
      const headers = ['txid', 'ordertxid', 'pair', 'time', 'type', 'ordertype', 'price', 'cost', 'fee', 'vol'];
      expect(krakenParser.detect(headers)).toBe(true);
    });

    it('rejects non-Kraken headers', () => {
      const headers = ['User_ID', 'UTC_Time', 'Account'];
      expect(krakenParser.detect(headers)).toBe(false);
    });
  });

  describe('parse ledger', () => {
    it('parses all rows correctly', () => {
      const result = krakenParser.parse(KRAKEN_LEDGER_CSV);
      expect(result.exchange).toBe('kraken');
      expect(result.rowsParsed).toBe(6);
      expect(result.rowsSkipped).toBe(0);
    });

    it('maps types correctly', () => {
      const result = krakenParser.parse(KRAKEN_LEDGER_CSV);
      const types = result.transactions.map(t => t.type);
      expect(types).toEqual(['deposit', 'buy', 'sell', 'withdrawal', 'staking', 'buy']);
    });

    it('normalizes Kraken asset codes', () => {
      const result = krakenParser.parse(KRAKEN_LEDGER_CSV);
      expect(result.transactions[0].asset).toBe('USD');
      expect(result.transactions[1].asset).toBe('BTC');
      expect(result.transactions[4].asset).toBe('ETH');
    });

    it('parses fees from ledger rows', () => {
      const result = krakenParser.parse(KRAKEN_LEDGER_CSV);
      // Row 3 (sell ZUSD) has fee 0.50
      expect(result.transactions[2].fee).toBe(0.5);
      // Row 4 (withdrawal XXBT) has fee 0.00050000
      expect(result.transactions[3].fee).toBe(0.0005);
    });

    it('generates unique IDs with kraken prefix', () => {
      const result = krakenParser.parse(KRAKEN_LEDGER_CSV);
      const ids = result.transactions.map(t => t.id);
      ids.forEach(id => expect(id).toMatch(/^kraken-/));
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  describe('parse trades', () => {
    it('parses all trade rows', () => {
      const result = krakenParser.parse(KRAKEN_TRADE_CSV);
      expect(result.rowsParsed).toBe(5);
    });

    it('maps buy/sell types', () => {
      const result = krakenParser.parse(KRAKEN_TRADE_CSV);
      expect(result.transactions[0].type).toBe('buy');
      expect(result.transactions[2].type).toBe('sell');
      expect(result.transactions[3].type).toBe('sell');
    });

    it('parses price, cost, fee, and volume', () => {
      const result = krakenParser.parse(KRAKEN_TRADE_CSV);
      const t = result.transactions[0];
      expect(t.pricePerUnit).toBe(18000);
      expect(t.totalDKK).toBe(2700);
      expect(t.fee).toBe(0.5);
      expect(t.amount).toBe(0.15);
    });

    it('handles non-prefixed pairs like SOLUSD', () => {
      const result = krakenParser.parse(KRAKEN_TRADE_CSV);
      const solTrade = result.transactions[4];
      expect(solTrade.amount).toBe(10);
      expect(solTrade.pricePerUnit).toBe(23.5);
    });
  });
});

// ---------------------------------------------------------------------------
// Coinbase Parser Tests
// ---------------------------------------------------------------------------

describe('Coinbase Parser', () => {
  describe('detect', () => {
    it('detects Coinbase headers', () => {
      const headers = ['Timestamp', 'Transaction Type', 'Asset', 'Quantity Transacted', 'Spot Price Currency'];
      expect(coinbaseParser.detect(headers)).toBe(true);
    });

    it('rejects non-Coinbase headers', () => {
      const headers = ['txid', 'refid', 'time', 'type'];
      expect(coinbaseParser.detect(headers)).toBe(false);
    });
  });

  describe('parse', () => {
    it('parses all rows correctly', () => {
      const result = coinbaseParser.parse(COINBASE_CSV);
      expect(result.exchange).toBe('coinbase');
      expect(result.rowsParsed).toBe(7);
      expect(result.rowsSkipped).toBe(0);
    });

    it('maps transaction types correctly', () => {
      const result = coinbaseParser.parse(COINBASE_CSV);
      const types = result.transactions.map(t => t.type);
      expect(types).toEqual(['buy', 'buy', 'sell', 'transfer', 'transfer', 'staking', 'airdrop']);
    });

    it('uses spot price when available', () => {
      const result = coinbaseParser.parse(COINBASE_CSV);
      expect(result.transactions[0].pricePerUnit).toBe(18000);
      expect(result.transactions[0].totalDKK).toBe(450);
    });

    it('parses fees correctly', () => {
      const result = coinbaseParser.parse(COINBASE_CSV);
      expect(result.transactions[0].fee).toBe(8.5);
      expect(result.transactions[1].fee).toBe(39);
      expect(result.transactions[3].fee).toBe(0); // Send has no fee
    });

    it('does not generate missing_price warnings when prices are present', () => {
      const result = coinbaseParser.parse(COINBASE_CSV);
      const priceWarnings = result.warnings.filter(w => w.type === 'missing_price');
      expect(priceWarnings.length).toBe(0);
    });

    it('generates missing_price warning for zero spot price', () => {
      const csvWithMissing = `Timestamp,Transaction Type,Asset,Quantity Transacted,Spot Price Currency,Spot Price at Transaction,Subtotal,Total (inclusive of fees and/or spread),Fees and/or Spread,Notes
2023-01-10T09:00:00Z,Buy,BTC,0.025,,0,,,,`;
      const result = coinbaseParser.parse(csvWithMissing);
      const priceWarnings = result.warnings.filter(w => w.type === 'missing_price');
      expect(priceWarnings.length).toBe(1);
    });

    it('generates unique IDs with coinbase prefix', () => {
      const result = coinbaseParser.parse(COINBASE_CSV);
      const ids = result.transactions.map(t => t.id);
      ids.forEach(id => expect(id).toMatch(/^coinbase-/));
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('handles metadata lines before headers', () => {
      const result = coinbaseParser.parse(COINBASE_WITH_METADATA_CSV);
      expect(result.rowsParsed).toBe(2);
      expect(result.transactions[0].type).toBe('buy');
      expect(result.transactions[1].type).toBe('sell');
    });

    it('preserves raw data and notes', () => {
      const result = coinbaseParser.parse(COINBASE_CSV);
      expect(result.transactions[0].rawData).toBeDefined();
      expect(result.transactions[0].notes).toContain('Bought 0.025 BTC');
    });
  });
});

// ---------------------------------------------------------------------------
// Auto-Detection Tests
// ---------------------------------------------------------------------------

describe('Auto-Detection (parseCSV)', () => {
  it('auto-detects Binance ledger format', () => {
    const result = parseCSV(BINANCE_LEDGER_CSV, 'binance_export.csv');
    expect(result.exchange).toBe('binance');
    expect(result.rowsParsed).toBeGreaterThan(0);
  });

  it('auto-detects Binance trade format', () => {
    const result = parseCSV(BINANCE_TRADE_CSV, 'binance_trades.csv');
    expect(result.exchange).toBe('binance');
  });

  it('auto-detects Kraken ledger format', () => {
    const result = parseCSV(KRAKEN_LEDGER_CSV, 'kraken_ledgers.csv');
    expect(result.exchange).toBe('kraken');
    expect(result.rowsParsed).toBeGreaterThan(0);
  });

  it('auto-detects Kraken trade format', () => {
    const result = parseCSV(KRAKEN_TRADE_CSV, 'kraken_trades.csv');
    expect(result.exchange).toBe('kraken');
  });

  it('auto-detects Coinbase format', () => {
    const result = parseCSV(COINBASE_CSV, 'coinbase.csv');
    expect(result.exchange).toBe('coinbase');
    expect(result.rowsParsed).toBeGreaterThan(0);
  });

  it('auto-detects Coinbase with metadata prefix', () => {
    const result = parseCSV(COINBASE_WITH_METADATA_CSV, 'coinbase_report.csv');
    expect(result.exchange).toBe('coinbase');
    expect(result.rowsParsed).toBe(2);
  });

  it('returns error for unrecognised format', () => {
    const unknownCSV = `Col1,Col2,Col3\na,b,c\n`;
    const result = parseCSV(unknownCSV, 'unknown.csv');
    expect(result.exchange).toBe('manual');
    expect(result.rowsParsed).toBe(0);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0].severity).toBe('error');
  });

  it('handles BOM characters', () => {
    const bomCSV = '\uFEFF' + COINBASE_CSV;
    const result = parseCSV(bomCSV, 'coinbase_bom.csv');
    expect(result.exchange).toBe('coinbase');
    expect(result.rowsParsed).toBe(7);
  });

  it('handles empty CSV', () => {
    const result = parseCSV('', 'empty.csv');
    expect(result.exchange).toBe('manual');
    expect(result.rowsParsed).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Edge Case Tests
// ---------------------------------------------------------------------------

describe('Edge Cases', () => {
  it('handles dates correctly across all parsers', () => {
    const binResult = binanceParser.parse(BINANCE_LEDGER_CSV);
    const krResult = krakenParser.parse(KRAKEN_LEDGER_CSV);
    const cbResult = coinbaseParser.parse(COINBASE_CSV);

    // All dates should be valid Date objects
    [...binResult.transactions, ...krResult.transactions, ...cbResult.transactions].forEach(t => {
      expect(t.date).toBeInstanceOf(Date);
      expect(t.date.getTime()).toBeGreaterThan(0);
    });
  });

  it('all transactions have required fields', () => {
    const results = [
      binanceParser.parse(BINANCE_LEDGER_CSV),
      krakenParser.parse(KRAKEN_TRADE_CSV),
      coinbaseParser.parse(COINBASE_CSV),
    ];

    for (const result of results) {
      for (const tx of result.transactions) {
        expect(tx.id).toBeTruthy();
        expect(tx.date).toBeInstanceOf(Date);
        expect(typeof tx.type).toBe('string');
        expect(tx.asset).toBeTruthy();
        expect(typeof tx.amount).toBe('number');
        expect(tx.amount).toBeGreaterThanOrEqual(0);
        expect(typeof tx.pricePerUnit).toBe('number');
        expect(typeof tx.fee).toBe('number');
        expect(tx.exchange).toBeTruthy();
      }
    }
  });

  it('skips rows with missing required fields', () => {
    const badCSV = `User_ID,UTC_Time,Account,Operation,Coin,Change,Remark
123456,2023-01-10 09:00:00,Spot,,BTC,0.5,
123456,2023-01-11 10:30:00,Spot,Buy,,0.5,
123456,2023-01-12 10:30:00,Spot,Buy,ETH,0.5,valid`;
    const result = binanceParser.parse(badCSV);
    expect(result.rowsParsed).toBe(1);
    expect(result.rowsSkipped).toBe(2);
  });
});
