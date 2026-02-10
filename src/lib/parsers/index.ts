import Papa from 'papaparse';
import type { ParseResult, ExchangeParser } from '@/lib/types';
import { binanceParser } from '@/lib/parsers/binance';
import { krakenParser } from '@/lib/parsers/kraken';
import { coinbaseParser } from '@/lib/parsers/coinbase';

const parsers: ExchangeParser[] = [
  coinbaseParser,
  binanceParser,
  krakenParser,
];

export function detectExchange(csvContent: string): ExchangeParser | null {
  const cleaned = csvContent.replace(/^\uFEFF/, '');

  // Coinbase CSVs may have metadata lines before headers — scan for the header row
  const lines = cleaned.split('\n');
  let headerLine = lines[0] || '';
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('Timestamp') || trimmed.includes('Transaction Type')) {
      headerLine = trimmed;
      break;
    }
  }

  const headerParsed = Papa.parse<string[]>(headerLine, { header: false });
  const headers = (headerParsed.data[0] || []).map(h => h.trim());

  for (const parser of parsers) {
    if (parser.detect(headers)) {
      return parser;
    }
  }

  return null;
}

export function parseCSV(csvContent: string, _filename?: string): ParseResult {
  const parser = detectExchange(csvContent);

  if (!parser) {
    return {
      transactions: [],
      warnings: [{
        type: 'unknown_asset',
        message: 'Could not detect exchange format. Supported formats: Binance, Kraken, Coinbase.',
        severity: 'error',
      }],
      exchange: 'manual',
      rowsParsed: 0,
      rowsSkipped: 0,
    };
  }

  return parser.parse(csvContent);
}

export { binanceParser } from '@/lib/parsers/binance';
export { krakenParser } from '@/lib/parsers/kraken';
export { coinbaseParser } from '@/lib/parsers/coinbase';
