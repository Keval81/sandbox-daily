export interface Instrument {
  /** Yahoo Finance symbol. */
  symbol: string;
  label: string;
  decimals: number;
  prefix?: string;
  suffix?: string;
}

export interface Quote {
  label: string;
  /** Already formatted for display, so server and client print the same string. */
  price: string;
  changePct: number;
}

export const INSTRUMENTS: Instrument[] = [
  { symbol: "^GSPC", label: "S&P 500", decimals: 2 },
  { symbol: "^IXIC", label: "Nasdaq", decimals: 2 },
  { symbol: "^DJI", label: "Dow", decimals: 2 },
  { symbol: "^FTSE", label: "FTSE 100", decimals: 2 },
  { symbol: "DX-Y.NYB", label: "Dollar Index", decimals: 2 },
  { symbol: "GBPUSD=X", label: "GBP/USD", decimals: 4 },
  { symbol: "EURUSD=X", label: "EUR/USD", decimals: 4 },
  { symbol: "GC=F", label: "Gold", decimals: 2, prefix: "$" },
  { symbol: "BZ=F", label: "Brent", decimals: 2, prefix: "$" },
  { symbol: "^TNX", label: "US 10Y", decimals: 2, suffix: "%" },
  { symbol: "BTC-USD", label: "Bitcoin", decimals: 0, prefix: "$" },
  { symbol: "ETH-USD", label: "Ethereum", decimals: 0, prefix: "$" },
];

export const MARKETS_REVALIDATE_SECONDS = 60;
/** Past this a last-good price is history, not a quote: show nothing instead. */
export const MARKETS_MAX_STALE_SECONDS = 15 * 60;

/** The homepage is prerendered and regenerated on a timer. Its quotes only
 *  seed the ticker (the browser refreshes them from /api/markets), so they can
 *  be as old as the page itself. */
export const MARKETS_PAGE_REVALIDATE_SECONDS = 600;

/** A `no-store` request inside a prerendered page makes Next throw on every
 *  regeneration ("Page changed from static to dynamic at runtime"), and the
 *  page then serves its build-time copy until the next deploy. Only a route
 *  that is dynamic anyway may use LIVE_FETCH. */
export const PAGE_FETCH: RequestInit = { next: { revalidate: MARKETS_PAGE_REVALIDATE_SECONDS } };
export const LIVE_FETCH: RequestInit = { cache: "no-store" };

const TIMEOUT_MS = 5000;

// range=1d makes chartPreviousClose the prior session's close; a longer range
// moves it back to the start of the range.
const chartUrl = (symbol: string): string =>
  `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;

const isUsable = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

export function parseYahooChart(payload: unknown): { price: number; changePct: number } | null {
  const meta = (
    payload as { chart?: { result?: { meta?: { regularMarketPrice?: unknown; chartPreviousClose?: unknown } }[] | null } } | null
  )?.chart?.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  const previous = meta?.chartPreviousClose;
  if (!isUsable(price) || !isUsable(previous)) return null;
  return { price, changePct: ((price - previous) / previous) * 100 };
}

export function formatPrice(price: number, style: Pick<Instrument, "decimals" | "prefix" | "suffix">): string {
  const digits = price.toLocaleString("en-US", {
    minimumFractionDigits: style.decimals,
    maximumFractionDigits: style.decimals,
  });
  return `${style.prefix ?? ""}${digits}${style.suffix ?? ""}`;
}

export function formatChange(changePct: number): string {
  const rounded = changePct.toFixed(2);
  if (Number(rounded) === 0) return "0.00%";
  return `${changePct > 0 ? "+" : ""}${rounded}%`;
}

/** Same seam as createWeatherReader: injectable fetch and clock, one shared
 *  in-flight request, in-process cache. */
export const createMarketsReader = (
  fetchImpl: typeof fetch = fetch,
  now: () => number = Date.now,
  caching: RequestInit = PAGE_FETCH
): (() => Promise<Quote[]>) => {
  let cached: { quotes: Quote[]; fetchedAt: number } | null = null;
  let inFlight: Promise<Quote[]> | null = null;

  const fetchOne = async (instrument: Instrument): Promise<Quote | null> => {
    try {
      const res = await fetchImpl(chartUrl(instrument.symbol), {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { "User-Agent": "Mozilla/5.0" },
        ...caching,
      });
      if (!res.ok) return null;
      const parsed = parseYahooChart(await res.json());
      if (!parsed) return null;
      return {
        label: instrument.label,
        price: formatPrice(parsed.price, instrument),
        changePct: parsed.changePct,
      };
    } catch {
      return null;
    }
  };

  const fetchFresh = async (nowMs: number): Promise<Quote[]> => {
    const results = await Promise.all(INSTRUMENTS.map(fetchOne));
    const quotes = results.filter((q): q is Quote => q !== null);
    if (quotes.length > 0) {
      cached = { quotes, fetchedAt: nowMs };
      return quotes;
    }
    const lastGoodStillCurrent = cached && nowMs - cached.fetchedAt <= MARKETS_MAX_STALE_SECONDS * 1000;
    return lastGoodStillCurrent && cached ? cached.quotes : [];
  };

  return async (): Promise<Quote[]> => {
    const nowMs = now();
    if (cached && nowMs - cached.fetchedAt < MARKETS_REVALIDATE_SECONDS * 1000) return cached.quotes;
    if (!inFlight) {
      inFlight = fetchFresh(nowMs).finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };
};

export const getMarketQuotes = createMarketsReader();
export const getLiveMarketQuotes = createMarketsReader(fetch, Date.now, LIVE_FETCH);
