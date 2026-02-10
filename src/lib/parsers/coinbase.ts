import Papa from 'papaparse';
import type { ExchangeParser, ParseResult, Transaction, TransactionType, TaxWarning } from '@/lib/types';

const EXPECTED_HEADERS = [
  'Timestamp',
  'Transaction Type',
  'Asset',
  'Quantity Transacted',
  'Spot Price Currency',
  'Spot Price at Transaction',
  'Subtotal',
  'Total (inclusive of fees and/or spread)',
  'Fees and/or Spread',
  'Notes',
];

function normalizeHeaders(headers: string[]): string[] {
  return headers.map(h => h.replace(/^\uFEFF/, '').trim());
}

function mapTransactionType(type: string): TransactionType {
  const t = type.toLowerCase().trim();
  if (t === 'buy') return 'buy';
  if (t === 'sell') return 'sell';
  if (t === 'send') return 'transfer';
  if (t === 'receive') return 'transfer';
  if (t === 'convert') return 'sell';
  if (t === 'coinbase earn' || t === 'learning reward' || t === 'rewards income') return 'airdrop';
  if (t === 'staking income') return 'staking';
  if (t === 'deposit') return 'deposit';
  if (t === 'withdrawal') return 'withdrawal';
  return 'buy';
}

function parseDate(dateStr: string): Date {
  const trimmed = dateStr.trim();
  // Coinbase uses ISO 8601: "2023-01-15T14:30:00Z"
  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) return d;
  return new Date(0);
}

export const coinbaseParser: ExchangeParser = {
  exchange: 'coinbase',

  detect(headers: string[]): boolean {
    const normalized = normalizeHeaders(headers);
    // Must have at least the key Coinbase headers
    const keyHeaders = ['Timestamp', 'Transaction Type', 'Asset', 'Quantity Transacted'];
    return keyHeaders.every(h => normalized.includes(h));
  },

  parse(csvContent: string): ParseResult {
    const cleaned = csvContent.replace(/^\uFEFF/, '');

    // Coinbase CSVs sometimes have metadata rows at the top before the actual headers.
    // We skip lines that start with non-header content until we find the real header row.
    const lines = cleaned.split('\n');
    let headerIndex = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('Timestamp') || line.includes('Transaction Type')) {
        headerIndex = i;
        break;
      }
    }
    const csvBody = lines.slice(headerIndex).join('\n');

    const parsed = Papa.parse<Record<string, string>>(csvBody, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h: string) => h.trim(),
    });

    const transactions: Transaction[] = [];
    const warnings: TaxWarning[] = [];
    let rowsSkipped = 0;

    for (let i = 0; i < parsed.data.length; i++) {
      const row = parsed.data[i];
      const timestamp = row['Timestamp'] || '';
      const txType = row['Transaction Type'] || '';
      const asset = row['Asset'] || '';
      const quantityStr = row['Quantity Transacted'] || '0';

      if (!timestamp || !txType || !asset) {
        rowsSkipped++;
        continue;
      }

      const quantity = Math.abs(parseFloat(quantityStr));
      if (isNaN(quantity)) {
        rowsSkipped++;
        continue;
      }

      const spotPrice = parseFloat(row['Spot Price at Transaction'] || '0');
      const subtotal = parseFloat(row['Subtotal'] || '0');
      const totalInclFees = parseFloat(row['Total (inclusive of fees and/or spread)'] || '0');
      const fees = parseFloat(row['Fees and/or Spread'] || '0');
      const spotCurrency = row['Spot Price Currency'] || 'USD';

      const date = parseDate(timestamp);
      const type = mapTransactionType(txType);
      const id = `coinbase-${date.getTime()}-${i}`;

      const hasPriceData = !isNaN(spotPrice) && spotPrice > 0;

      const tx: Transaction = {
        id,
        date,
        type,
        asset: asset.toUpperCase(),
        amount: quantity,
        pricePerUnit: hasPriceData ? spotPrice : 0,
        totalDKK: hasPriceData ? (isNaN(subtotal) ? quantity * spotPrice : subtotal) : 0,
        fee: isNaN(fees) ? 0 : fees,
        feeAsset: spotCurrency,
        exchange: 'coinbase',
        rawData: { ...row },
        notes: `${txType}${row['Notes'] ? ' — ' + row['Notes'] : ''}`,
      };

      if (!hasPriceData) {
        warnings.push({
          type: 'missing_price',
          message: `Missing spot price for ${asset} on ${date.toISOString()}`,
          transactionId: id,
          severity: 'warning',
        });
      }

      transactions.push(tx);
    }

    return {
      transactions,
      warnings,
      exchange: 'coinbase',
      rowsParsed: transactions.length,
      rowsSkipped,
    };
  },
};
