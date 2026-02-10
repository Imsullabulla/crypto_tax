// ============================================================================
// Historical Price Service — CoinGecko API with caching and rate limiting
// ============================================================================

import { getUsdToDkkRate } from '@/lib/services/forex-service';

const COINGECKO_BASE = 'https://api.coingecko.com/api/v3';

/** Map common ticker symbols to CoinGecko IDs */
const SYMBOL_TO_COINGECKO_ID: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  BNB: 'binancecoin',
  USDT: 'tether',
  USDC: 'usd-coin',
  ADA: 'cardano',
  DOT: 'polkadot',
  DOGE: 'dogecoin',
  XRP: 'ripple',
  MATIC: 'matic-network',
  AVAX: 'avalanche-2',
  LINK: 'chainlink',
  LTC: 'litecoin',
  BCH: 'bitcoin-cash',
  ATOM: 'cosmos',
  UNI: 'uniswap',
  AAVE: 'aave',
  CRO: 'crypto-com-chain',
  FIL: 'filecoin',
  NEAR: 'near',
  APE: 'apecoin',
  SAND: 'the-sandbox',
  MANA: 'decentraland',
  AXS: 'axie-infinity',
  ENJ: 'enjincoin',
  FTM: 'fantom',
  ONE: 'harmony',
  ALGO: 'algorand',
  ICP: 'internet-computer',
  VET: 'vechain',
  HBAR: 'hedera-hashgraph',
  EGLD: 'elrond-erd-2',
  THETA: 'theta-token',
  XTZ: 'tezos',
  EOS: 'eos',
  FLOW: 'flow',
  KAVA: 'kava',
  ZIL: 'zilliqa',
  ENS: 'ethereum-name-service',
  LDO: 'lido-dao',
  RPL: 'rocket-pool',
  ARB: 'arbitrum',
  OP: 'optimism',
  APT: 'aptos',
  SUI: 'sui',
  SEI: 'sei-network',
  TIA: 'celestia',
  JUP: 'jupiter-exchange-solana',
  WIF: 'dogwifcoin',
  BONK: 'bonk',
  PEPE: 'pepe',
  SHIB: 'shiba-inu',
  FLOKI: 'floki',
  RENDER: 'render-token',
  GRT: 'the-graph',
  FET: 'artificial-superintelligence-alliance',
  RNDR: 'render-token',
  INJ: 'injective-protocol',
  STX: 'blockstack',
  RUNE: 'thorchain',
  OSMO: 'osmosis',
  TRX: 'tron',
  TON: 'the-open-network',
  CAKE: 'pancakeswap-token',
  CRV: 'curve-dao-token',
  MKR: 'maker',
  COMP: 'compound-governance-token',
  SNX: 'havven',
  YFI: 'yearn-finance',
  SUSHI: 'sushi',
  BAL: 'balancer',
  '1INCH': '1inch',
};

/** Approximate USD -> DKK rate used only as last-resort fallback */
const USD_TO_DKK_FALLBACK = 6.9;

/** Max requests per minute for CoinGecko free tier */
const RATE_LIMIT_PER_MINUTE = 10;

/** In-memory price cache: key = "ASSET-YYYY-MM-DD" -> price in DKK */
const priceCache = new Map<string, number>();

/** Timestamps of recent API calls for rate limiting */
const requestTimestamps: number[] = [];

/** localStorage key for persistent price cache */
const CACHE_KEY = 'cryptotax-price-cache';

// ---------------------------------------------------------------------------
// Persistent cache (localStorage, SSR-safe)
// ---------------------------------------------------------------------------

function loadCacheFromStorage(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = localStorage.getItem(CACHE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        for (const [key, value] of Object.entries(parsed)) {
          priceCache.set(key, value as number);
        }
      }
    }
  } catch {
    /* SSR or storage unavailable */
  }
}

function saveCacheToStorage(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const obj: Record<string, number> = {};
      priceCache.forEach((v, k) => {
        obj[k] = v;
      });
      localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
    }
  } catch {
    /* SSR or storage unavailable */
  }
}

// Load cache on module init
loadCacheFromStorage();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function cacheKey(asset: string, date: Date): string {
  const d = date.toISOString().slice(0, 10); // YYYY-MM-DD
  return `${asset.toUpperCase()}-${d}`;
}

function formatDateForCoinGecko(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function resolveCoinGeckoId(symbol: string): string | undefined {
  return SYMBOL_TO_COINGECKO_ID[symbol.toUpperCase()];
}

/** Sleep for `ms` milliseconds */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Wait until we are within the rate limit window */
async function waitForRateLimit(): Promise<void> {
  const now = Date.now();
  // Remove timestamps older than 60 seconds
  while (requestTimestamps.length > 0 && requestTimestamps[0]! < now - 60_000) {
    requestTimestamps.shift();
  }

  if (requestTimestamps.length >= RATE_LIMIT_PER_MINUTE) {
    const oldest = requestTimestamps[0]!;
    const waitMs = oldest + 60_000 - now + 100; // +100ms safety buffer
    console.warn(`[price-service] Rate limit reached, waiting ${waitMs}ms`);
    await sleep(waitMs);
    // Clean up again after waiting
    return waitForRateLimit();
  }
}

// ---------------------------------------------------------------------------
// CoinGecko search fallback
// ---------------------------------------------------------------------------

/**
 * Search CoinGecko for a symbol and return the coin ID if an exact match is found.
 * Caches the result in SYMBOL_TO_COINGECKO_ID for future lookups.
 */
async function searchCoinGeckoId(symbol: string): Promise<string | undefined> {
  try {
    await waitForRateLimit();
    requestTimestamps.push(Date.now());

    const response = await fetch(
      `${COINGECKO_BASE}/search?query=${encodeURIComponent(symbol)}`,
    );
    if (!response.ok) return undefined;

    const data = await response.json();
    const coins = data?.coins;
    if (!Array.isArray(coins) || coins.length === 0) return undefined;

    // Look for an exact symbol match (case-insensitive)
    const upper = symbol.toUpperCase();
    const match = coins.find(
      (c: { symbol?: string }) => c.symbol?.toUpperCase() === upper,
    );
    if (!match?.id) return undefined;

    // Cache for future lookups
    SYMBOL_TO_COINGECKO_ID[upper] = match.id;
    return match.id;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Core API call
// ---------------------------------------------------------------------------

async function fetchPriceFromCoinGecko(
  coinId: string,
  date: Date,
): Promise<number> {
  await waitForRateLimit();

  const dateStr = formatDateForCoinGecko(date);
  const url = `${COINGECKO_BASE}/coins/${coinId}/history?date=${dateStr}&localization=false`;

  requestTimestamps.push(Date.now());

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `CoinGecko API error: ${response.status} ${response.statusText} for ${coinId} on ${dateStr}`,
    );
  }

  const data = await response.json();
  const marketData = data?.market_data?.current_price;

  if (!marketData) {
    throw new Error(
      `No market data returned for ${coinId} on ${dateStr}`,
    );
  }

  // Prefer DKK price directly
  if (marketData.dkk != null) {
    return marketData.dkk as number;
  }

  // Fallback: convert from USD using dynamic forex rate
  if (marketData.usd != null) {
    let rate = USD_TO_DKK_FALLBACK;
    try {
      rate = await getUsdToDkkRate(date);
    } catch {
      /* use fallback rate */
    }
    console.warn(
      `[price-service] DKK price not available for ${coinId} on ${dateStr}, ` +
        `using USD (${marketData.usd}) x ${rate} rate`,
    );
    return (marketData.usd as number) * rate;
  }

  throw new Error(
    `Neither DKK nor USD price found for ${coinId} on ${dateStr}`,
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Get the historical price of a crypto asset in DKK on a specific date.
 *
 * @param asset  Ticker symbol (e.g. "BTC", "ETH")
 * @param date   The date for the price lookup
 * @returns      Price per unit in DKK
 */
export async function getHistoricalPrice(
  asset: string,
  date: Date,
): Promise<number> {
  const key = cacheKey(asset, date);
  const cached = priceCache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  // Try static mapping first, then search API fallback
  let coinId = resolveCoinGeckoId(asset);
  if (!coinId) {
    coinId = await searchCoinGeckoId(asset);
  }

  if (!coinId) {
    throw new Error(
      `Unknown asset "${asset}". Could not resolve CoinGecko ID via mapping or search.`,
    );
  }

  const price = await fetchPriceFromCoinGecko(coinId, date);
  priceCache.set(key, price);
  saveCacheToStorage();
  return price;
}

/**
 * Batch-fetch historical prices with automatic rate limiting.
 *
 * @param requests  Array of { asset, date } to look up
 * @returns         Map from cache key ("ASSET-YYYY-MM-DD") to price in DKK
 */
export async function getHistoricalPrices(
  requests: Array<{ asset: string; date: Date }>,
): Promise<Map<string, number>> {
  const results = new Map<string, number>();

  for (const req of requests) {
    const key = cacheKey(req.asset, req.date);
    try {
      const price = await getHistoricalPrice(req.asset, req.date);
      results.set(key, price);
    } catch (error) {
      console.error(
        `[price-service] Failed to fetch price for ${key}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  return results;
}
