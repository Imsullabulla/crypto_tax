import Papa from 'papaparse';
import type { ExchangeParser, ParseResult, Transaction, TransactionType, TaxWarning } from '@/lib/types';

const LEDGER_HEADERS = ['txid', 'refid', 'time', 'type', 'aclass', 'asset', 'amount', 'fee', 'balance'];
const TRADE_HEADERS = ['txid', 'ordertxid', 'pair', 'time', 'type', 'ordertype', 'price', 'cost', 'fee', 'vol'];

// Kraken uses X/Z prefixes for crypto/fiat assets
const ASSET_MAP: Record<string, string> = {
  'XXBT': 'BTC',
  'XBT': 'BTC',
  'XETH': 'ETH',
  'XLTC': 'LTC',
  'XXRP': 'XRP',
  'XXLM': 'XLM',
  'XDOGE': 'DOGE',
  'XXMR': 'XMR',
  'XZEC': 'ZEC',
  'XREP': 'REP',
  'XETC': 'ETC',
  'ZUSD': 'USD',
  'ZEUR': 'EUR',
  'ZGBP': 'GBP',
  'ZCAD': 'CAD',
  'ZJPY': 'JPY',
  'ZDKK': 'DKK',
};

function normalizeAsset(asset: string): string {
  const trimmed = asset.trim().toUpperCase();
  if (ASSET_MAP[trimmed]) return ASSET_MAP[trimmed];
  // Strip leading X or Z if 4+ chars (Kraken convention)
  if (trimmed.length >= 4 && (trimmed.startsWith('X') || trimmed.startsWith('Z'))) {
    const stripped = trimmed.slice(1);
    if (ASSET_MAP[trimmed]) return ASSET_MAP[trimmed];
    return stripped;
  }
  return trimmed;
}

function normalizeHeaders(headers: string[]): string[] {
  return headers.map(h => h.replace(/^\uFEFF/, '').trim());
}

function mapType(type: string, subtype?: string): TransactionType {
  const t = type.toLowerCase().trim();
  const s = (subtype || '').toLowerCase().trim();
  if (t === 'buy' || t === 'trade' && s === 'buy') return 'buy';
  if (t === 'sell' || t === 'trade' && s === 'sell') return 'sell';
  if (t === 'deposit') return 'deposit';
  if (t === 'withdrawal') return 'withdrawal';
  if (t === 'transfer') return 'transfer';
  if (t === 'staking') return 'staking';
  if (t === 'airdrop') return 'airdrop';
  return 'buy';
}

function parseDate(dateStr: string): Date {
  const trimmed = dateStr.trim();
  // Kraken format: "2023-01-15 14:30:00.0000"
  const clean = trimmed.replace(/\.(\d+)$/, (_, ms) => '.' + ms.slice(0, 3));
  const d = new Date(clean.replace(' ', 'T') + 'Z');
  if (!isNaN(d.getTime())) return d;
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
    const type = row['type'] || '';
    const asset = row['asset'] || '';
    const amountStr = row['amount'] || '0';
    const feeStr = row['fee'] || '0';

    if (!type || !asset) {
      rowsSkipped++;
      continue;
    }

    const amount = Math.abs(parseFloat(amountStr));
    const fee = Math.abs(parseFloat(feeStr));

    if (isNaN(amount)) {
      rowsSkipped++;
      continue;
    }

    const date = parseDate(row['time'] || '');
    const txType = mapType(type, row['subtype']);
    const normalizedAsset = normalizeAsset(asset);
    const id = `kraken-${date.getTime()}-${i}`;

    const tx: Transaction = {
      id,
      date,
      type: txType,
      asset: normalizedAsset,
      amount,
      pricePerUnit: 0,
      totalDKK: 0,
      fee: isNaN(fee) ? 0 : fee,
      feeAsset: normalizedAsset,
      exchange: 'kraken',
      rawData: { ...row },
      notes: `${type}${row['subtype'] ? ' / ' + row['subtype'] : ''}`,
    };

    warnings.push({
      type: 'missing_price',
      message: `Missing price for ${normalizedAsset} on ${date.toISOString()} — price must be fetched externally`,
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
    const pair = row['pair'] || '';
    const typeStr = (row['type'] || '').toLowerCase().trim();
    const price = parseFloat(row['price'] || '0');
    const cost = parseFloat(row['cost'] || '0');
    const fee = parseFloat(row['fee'] || '0');
    const vol = parseFloat(row['vol'] || '0');

    if (!pair || isNaN(vol) || vol === 0) {
      rowsSkipped++;
      continue;
    }

    // Split pair — Kraken pairs like XXBTZUSD, XETHZEUR, or BTC/USD
    let baseAsset = pair;
    let quoteAsset = '';
    if (pair.includes('/')) {
      const [b, q] = pair.split('/');
      baseAsset = normalizeAsset(b);
      quoteAsset = normalizeAsset(q);
    } else {
      // Try known prefixed pairs
      const midpoints = [4, 3, 5];
      for (const mid of midpoints) {
        if (mid < pair.length) {
          const base = pair.slice(0, mid);
          const quote = pair.slice(mid);
          const nb = normalizeAsset(base);
          const nq = normalizeAsset(quote);
          if (nb !== base || nq !== quote) {
            baseAsset = nb;
            quoteAsset = nq;
            break;
          }
        }
      }
      if (!quoteAsset) {
        baseAsset = normalizeAsset(pair);
      }
    }

    const date = parseDate(row['time'] || '');
    const type: TransactionType = typeStr === 'sell' ? 'sell' : 'buy';
    const id = `kraken-${date.getTime()}-${i}`;

    const tx: Transaction = {
      id,
      date,
      type,
      asset: baseAsset,
      amount: vol,
      pricePerUnit: isNaN(price) ? 0 : price,
      totalDKK: isNaN(cost) ? 0 : cost,
      fee: isNaN(fee) ? 0 : fee,
      feeAsset: quoteAsset || 'DKK',
      exchange: 'kraken',
      rawData: { ...row },
      notes: `Trade ${pair} ${typeStr}`,
    };

    if (price === 0 || isNaN(price)) {
      warnings.push({
        type: 'missing_price',
        message: `Missing price for ${pair} on ${date.toISOString()}`,
        transactionId: id,
        severity: 'warning',
      });
    }

    transactions.push(tx);
  }

  return { transactions, warnings, rowsSkipped };
}

export const krakenParser: ExchangeParser = {
  exchange: 'kraken',

  detect(headers: string[]): boolean {
    const normalized = normalizeHeaders(headers);
    const hasLedger = LEDGER_HEADERS.every(h => normalized.includes(h));
    const hasTrade = TRADE_HEADERS.every(h => normalized.includes(h));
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
      exchange: 'kraken',
      rowsParsed: result.transactions.length,
      rowsSkipped: result.rowsSkipped,
    };
  },
};
