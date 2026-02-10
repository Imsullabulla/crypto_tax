// ============================================================================
// Historical Forex Rate Service — ECB Data API with caching
// ============================================================================

const FOREX_CACHE = new Map<string, number>();
const FOREX_CACHE_KEY = 'cryptotax-forex-cache';
const FALLBACK_USD_DKK = 6.9;
const FALLBACK_EUR_DKK = 7.46;

// ---------------------------------------------------------------------------
// Cache helpers (localStorage, SSR-safe)
// ---------------------------------------------------------------------------

function forexCacheKey(from: string, to: string, date: Date): string {
  return `${from}-${to}-${date.toISOString().slice(0, 10)}`;
}

function loadForexCache(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = localStorage.getItem(FOREX_CACHE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        for (const [key, value] of Object.entries(parsed)) {
          FOREX_CACHE.set(key, value as number);
        }
      }
    }
  } catch {
    /* SSR or storage unavailable */
  }
}

function saveForexCache(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const obj: Record<string, number> = {};
      FOREX_CACHE.forEach((v, k) => {
        obj[k] = v;
      });
      localStorage.setItem(FOREX_CACHE_KEY, JSON.stringify(obj));
    }
  } catch {
    /* SSR or storage unavailable */
  }
}

// Load cache on module init
loadForexCache();

// ---------------------------------------------------------------------------
// ECB API
// ---------------------------------------------------------------------------

/**
 * Fetch EUR/DKK and EUR/USD rates from ECB Statistical Data Warehouse
 * for a given date. ECB only publishes rates on business days, so we
 * expand the search window to cover weekends/holidays.
 */
async function fetchEcbRate(
  date: Date,
): Promise<{ eurDkk: number; eurUsd: number } | null> {
  try {
    const dateStr = date.toISOString().slice(0, 10);

    // Fetch a 7-day window ending at the target date to handle weekends
    const startDate = new Date(date);
    startDate.setDate(startDate.getDate() - 7);
    const startStr = startDate.toISOString().slice(0, 10);

    const [dkkRes, usdRes] = await Promise.all([
      fetch(
        `https://data-api.ecb.europa.eu/service/data/EXR/D.DKK.EUR.SP00.A?startPeriod=${startStr}&endPeriod=${dateStr}&format=csvdata`,
      ),
      fetch(
        `https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?startPeriod=${startStr}&endPeriod=${dateStr}&format=csvdata`,
      ),
    ]);

    if (!dkkRes.ok || !usdRes.ok) return null;

    const dkkCsv = await dkkRes.text();
    const usdCsv = await usdRes.text();

    const eurDkk = parseEcbCsvLastValue(dkkCsv);
    const eurUsd = parseEcbCsvLastValue(usdCsv);

    if (eurDkk === null || eurUsd === null) return null;

    return { eurDkk, eurUsd };
  } catch {
    return null;
  }
}

/**
 * Parse ECB CSV response and extract the last OBS_VALUE.
 * ECB CSV format has a header row with column names; OBS_VALUE is one column.
 */
function parseEcbCsvLastValue(csv: string): number | null {
  const lines = csv.trim().split('\n');
  if (lines.length < 2) return null;

  const header = lines[0]!.split(',');
  const obsIndex = header.findIndex(
    (h) => h.trim().toUpperCase() === 'OBS_VALUE',
  );
  if (obsIndex === -1) return null;

  // Take the last data line (closest to target date)
  const lastLine = lines[lines.length - 1]!;
  const cols = lastLine.split(',');
  const val = parseFloat(cols[obsIndex]!);

  return isNaN(val) ? null : val;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Get the USD/DKK exchange rate for a specific date.
 * Uses ECB data (EUR/DKK / EUR/USD), falls back to hardcoded rate.
 */
export async function getUsdToDkkRate(date: Date): Promise<number> {
  const key = forexCacheKey('USD', 'DKK', date);
  const cached = FOREX_CACHE.get(key);
  if (cached !== undefined) return cached;

  try {
    const ecb = await fetchEcbRate(date);
    if (ecb) {
      // USD/DKK = EUR/DKK / EUR/USD
      const rate = ecb.eurDkk / ecb.eurUsd;
      FOREX_CACHE.set(key, rate);
      saveForexCache();
      return rate;
    }
  } catch {
    /* fall through to fallback */
  }

  return FALLBACK_USD_DKK;
}

/**
 * Get the EUR/DKK exchange rate for a specific date.
 * Uses ECB data directly, falls back to hardcoded rate.
 */
export async function getEurToDkkRate(date: Date): Promise<number> {
  const key = forexCacheKey('EUR', 'DKK', date);
  const cached = FOREX_CACHE.get(key);
  if (cached !== undefined) return cached;

  try {
    const ecb = await fetchEcbRate(date);
    if (ecb) {
      FOREX_CACHE.set(key, ecb.eurDkk);
      saveForexCache();
      return ecb.eurDkk;
    }
  } catch {
    /* fall through to fallback */
  }

  return FALLBACK_EUR_DKK;
}

/**
 * Convert an amount from a given currency to DKK.
 * Supports DKK (no-op), USD, and EUR.
 */
export async function convertToDKK(
  amount: number,
  currency: string,
  date: Date,
): Promise<number> {
  if (currency === 'DKK') return amount;
  if (currency === 'USD') return amount * (await getUsdToDkkRate(date));
  if (currency === 'EUR') return amount * (await getEurToDkkRate(date));
  throw new Error(`Unsupported currency: ${currency}`);
}
