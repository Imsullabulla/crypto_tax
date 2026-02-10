import Papa from 'papaparse';
import type { ExchangeParser, ParseResult, Transaction, TransactionType, TaxWarning } from '@/lib/types';

const LEDGER_HEADERS = ['User_ID', 'UTC_Time', 'Account', 'Operation', 'Coin', 'Change', 'Remark'];
const TRADE_HEADERS = ['Date(UTC)', 'OrderNo', 'Pair', 'Type', 'Order Price', 'Order Amount', 'AvgTrading Price', 'Filled', 'Total', 'status'];

function normalizeHeaders(headers: string[]): string[] {
  return headers.map(h => h.replace(/^\uFEFF/, '').trim());
}

function mapOperation(operation: string): TransactionType {
  const op = operation.toLowerCase().trim();
  if (op === 'buy' || op === 'spot buy') return 'buy';
  if (op === 'sell' || op === 'spot sell') return 'sell';
  if (op === 'fee' || op === 'transaction fee' || op === 'commission') return 'fee';
  if (op === 'deposit' || op === 'fiat deposit') return 'deposit';
  if (op === 'withdrawal' || op === 'fiat withdrawal' || op === 'withdraw') return 'withdrawal';
  if (op.includes('transfer')) return 'transfer';
  if (op === 'staking rewards' || op === 'staking' || op === 'pos savings interest') return 'staking';
  if (op === 'airdrop' || op === 'distribution') return 'airdrop';
  return 'buy';
}

function parseDate(dateStr: string): Date {
  const trimmed = dateStr.trim();
  // Binance format: "2023-01-15 14:30:00"
  const d = new Date(trimmed.replace(' ', 'T') + 'Z');
  if (!isNaN(d.getTime())) return d;
  // Fallback
  const fallback = new Date(trimmed);
  if (!isNaN(fallback.getTime())) return fallback;
  return new Date(0);
}

function parseLedger(rows: Record<string, string>[]): { transactions: Transaction[]; warnings: TaxWarning[]; rowsSkipped: number } {
  const transactions: Transaction[] = [];
  const warnings: TaxWarning[] = [];
  let rowsSkipped = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const operation = row['Operation'] || '';
    const coin = row['Coin'] || '';
    const changeStr = row['Change'] || '0';

    if (!operation || !coin) {
      rowsSkipped++;
      continue;
    }

    const amount = Math.abs(parseFloat(changeStr));
    if (isNaN(amount)) {
      rowsSkipped++;
      continue;
    }

    const date = parseDate(row['UTC_Time'] || '');
    const type = mapOperation(operation);
    const id = `binance-${date.getTime()}-${i}`;

    const tx: Transaction = {
      id,
      date,
      type,
      asset: coin.toUpperCase(),
      amount,
      pricePerUnit: 0,
      totalDKK: 0,
      fee: 0,
      feeAsset: 'DKK',
      exchange: 'binance',
      rawData: { ...row },
      notes: operation,
    };

    warnings.push({
      type: 'missing_price',
      message: `Missing price for ${coin} on ${date.toISOString()} — price must be fetched externally`,
      transactionId: id,
      severity: 'warning',
    });

    transactions.push(tx);
  }

  return { transactions, warnings, rowsSkipped };
}

function parseTrades(rows: Record<string, string>[]): { transactions: Transaction[]; warnings: TaxWarning[]; rowsSkipped: number } {
  const transactions: Transaction[] = [];
  const warnings: TaxWarning[] = [];
  let rowsSkipped = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const pair = row['Pair'] || '';
    const typeStr = (row['Type'] || '').toLowerCase().trim();
    const status = (row['status'] || '').toLowerCase().trim();

    if (status === 'canceled' || status === 'cancelled') {
      rowsSkipped++;
      continue;
    }

    const filled = parseFloat(row['Filled'] || '0');
    const total = parseFloat(row['Total'] || '0');
    const avgPrice = parseFloat(row['AvgTrading Price'] || '0');

    if (!pair || isNaN(filled) || filled === 0) {
      rowsSkipped++;
      continue;
    }

    // Extract base asset from pair (e.g., "BTCUSDT" -> "BTC")
    const knownQuotes = ['USDT', 'BUSD', 'USDC', 'BTC', 'ETH', 'BNB', 'EUR', 'USD', 'GBP', 'TRY', 'AUD'];
    let baseAsset = pair;
    let quoteAsset = '';
    for (const q of knownQuotes) {
      if (pair.endsWith(q) && pair.length > q.length) {
        baseAsset = pair.slice(0, -q.length);
        quoteAsset = q;
        break;
      }
    }

    const date = parseDate(row['Date(UTC)'] || '');
    const type: TransactionType = typeStr === 'sell' ? 'sell' : 'buy';
    const id = `binance-${date.getTime()}-${i}`;

    const tx: Transaction = {
      id,
      date,
      type,
      asset: baseAsset.toUpperCase(),
      amount: filled,
      pricePerUnit: isNaN(avgPrice) ? 0 : avgPrice,
      totalDKK: isNaN(total) ? 0 : total,
      fee: 0,
      feeAsset: quoteAsset || 'DKK',
      exchange: 'binance',
      rawData: { ...row },
      notes: `Trade ${pair} ${typeStr}`,
    };

    if (avgPrice === 0 || isNaN(avgPrice)) {
      warnings.push({
        type: 'missing_price',
        message: `Missing trading price for ${pair} on ${date.toISOString()}`,
        transactionId: id,
        severity: 'warning',
      });
    }

    transactions.push(tx);
  }

  return { transactions, warnings, rowsSkipped };
}

export const binanceParser: ExchangeParser = {
  exchange: 'binance',

  detect(headers: string[]): boolean {
    const normalized = normalizeHeaders(headers);
    const hasLedger = LEDGER_HEADERS.every(h => normalized.includes(h));
    const hasTrade = TRADE_HEADERS.filter(h => h !== 'status').every(h => normalized.includes(h));
    return hasLedger || hasTrade;
  },

  parse(csvContent: string): ParseResult {
    const cleaned = csvContent.replace(/^\uFEFF/, '');
    const parsed = Papa.parse<Record<string, string>>(cleaned, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h: string) => h.trim(),
    });

    const headers = parsed.meta.fields || [];
    const normalized = normalizeHeaders(headers);
    const isLedger = LEDGER_HEADERS.every(h => normalized.includes(h));

    const result = isLedger ? parseLedger(parsed.data) : parseTrades(parsed.data);

    return {
      transactions: result.transactions,
      warnings: result.warnings,
      exchange: 'binance',
      rowsParsed: result.transactions.length,
      rowsSkipped: result.rowsSkipped,
    };
  },
};
