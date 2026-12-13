// 시세: Yahoo Finance 차트 주소 (키 없음, 비공식)
// - 한국투자증권(KIS) 키가 없을 때 실제 시세를 쓰기 위한 공급자. MARKET_PROVIDER=yahoo 로 켠다.
// - 공식 API가 아니어서 예고 없이 바뀌거나 막힐 수 있고, 약관상 개인·비상업 용도로만 쓴다.
// - 국내 시세는 약 20분 늦다. 서버는 종목마다 1시간에 한 번만 묻는다 (market.js의 cacheMs).
import { findCatalogEntry } from "../../shared/symbols.js";

const BASE = "https://query1.finance.yahoo.com/v8/finance/chart/";
const HOUR = 60 * 60 * 1000;

/** 우리 종목 → Yahoo 기호. 국내는 코스피 .KS, 코스닥 .KQ */
export function yahooSymbol(symbol) {
  if (symbol.market === "KR") {
    const board = findCatalogEntry(symbol)?.board;
    return `${symbol.code}.${board === "KOSDAQ" ? "KQ" : "KS"}`;
  }
  // BRK/B, BRK.B → BRK-B
  return symbol.code.replace(/[/.]/g, "-");
}

/** 지수: Yahoo는 지수 자체를 주므로 ETF로 대신하지 않는다 */
export const YAHOO_INDICES = [
  { id: "KOSPI", name: "코스피", market: "KR", ticker: "^KS11" },
  { id: "KOSDAQ", name: "코스닥", market: "KR", ticker: "^KQ11" },
  { id: "SPX", name: "S&P 500", market: "US", ticker: "^GSPC" },
  { id: "NDX", name: "나스닥 100", market: "US", ticker: "^NDX" },
  { id: "DJI", name: "다우존스", market: "US", ticker: "^DJI" },
  { id: "USDKRW", name: "원/달러", market: "FX", ticker: "KRW=X" },
];

const round = (v, digits = 4) => (Number.isFinite(v) ? Math.round(v * 10 ** digits) / 10 ** digits : null);

/**
 * 차트 응답 → 일봉 (거래소 현지 날짜). 값이 빠진 날은 버린다.
 * @returns {{ candles: { date: string, open: number, high: number, low: number, close: number, volume: number }[], meta: object }}
 */
export function parseYahooChart(body) {
  const result = body?.chart?.result?.[0];
  if (!result) {
    const message = body?.chart?.error?.description ?? "시세 응답이 비어 있어요";
    throw new Error(`Yahoo 시세: ${message}`);
  }
  const meta = result.meta ?? {};
  const offset = Number(meta.gmtoffset) || 0;
  const q = result.indicators?.quote?.[0] ?? {};
  const candles = [];
  (result.timestamp ?? []).forEach((ts, i) => {
    const [open, high, low, close] = [q.open?.[i], q.high?.[i], q.low?.[i], q.close?.[i]];
    if (![open, high, low, close].every((v) => Number.isFinite(v) && v > 0)) return;
    const date = new Date((ts + offset) * 1000).toISOString().slice(0, 10);
    const candle = { date, open: round(open), high: round(high), low: round(low), close: round(close), volume: Math.max(0, Math.round(q.volume?.[i] ?? 0)) };
    // 같은 날이 두 번 오면 (장중 갱신분) 뒤의 것을 쓴다
    if (candles.length && candles[candles.length - 1].date === date) candles[candles.length - 1] = candle;
    else candles.push(candle);
  });
  return { candles, meta };
}

/** 현재가와 전일 대비. 오늘 봉이 있으면 그 전 봉의 종가와 비교한다 */
export function quoteFromChart({ candles, meta }) {
  const offset = Number(meta.gmtoffset) || 0;
  const price = Number.isFinite(meta.regularMarketPrice) ? meta.regularMarketPrice : candles.at(-1)?.close;
  if (!Number.isFinite(price)) throw new Error("Yahoo 시세: 현재가가 없어요");
  const tradeDate = meta.regularMarketTime ? new Date((meta.regularMarketTime + offset) * 1000).toISOString().slice(0, 10) : candles.at(-1)?.date;
  const prev = [...candles].reverse().find((c) => c.date < tradeDate);
  const prevClose = prev?.close ?? meta.chartPreviousClose ?? null;
  const change = prevClose ? round(price - prevClose) : 0;
  const changePercent = prevClose ? round(((price - prevClose) / prevClose) * 100, 2) : 0;
  const today = candles.find((c) => c.date === tradeDate);
  return { price: round(price), change, changePercent, volume: Number(meta.regularMarketVolume ?? today?.volume ?? 0), tradeDate };
}

/**
 * @param {{ fetchImpl?: typeof fetch }} [options]
 */
export function createYahooProvider({ fetchImpl = (...a) => fetch(...a) } = {}) {
  // 현재가와 일봉을 한 번의 요청으로 받으므로, 같은 기호는 잠깐 동안 응답을 함께 쓴다
  const recent = new Map(); // ticker → { at, promise }
  // 종목 찾기처럼 수십 종목을 한꺼번에 물을 때 Yahoo에 한 번에 4개씩만 보낸다 (막히지 않도록)
  let running = 0;
  const waiting = [];
  const slot = () => (running < 4 ? (running++, Promise.resolve()) : new Promise((resolve) => waiting.push(resolve)));
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else running--;
  };

  async function load(ticker) {
    await slot();
    try {
      return await loadNow(ticker);
    } finally {
      release();
    }
  }

  async function loadNow(ticker) {
    const url = `${BASE}${encodeURIComponent(ticker)}?interval=1d&range=1y&includePrePost=false`;
    const res = await fetchImpl(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; Econova/1.0)", Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) throw Object.assign(new Error("Yahoo 시세: 없는 종목이에요"), { status: 404 });
    if (!res.ok) throw new Error(`Yahoo 시세 요청 실패 (${res.status})`);
    return parseYahooChart(await res.json());
  }

  function chart(ticker) {
    const hit = recent.get(ticker);
    if (hit && Date.now() - hit.at < 60_000) return hit.promise;
    const promise = load(ticker);
    recent.set(ticker, { at: Date.now(), promise });
    promise.catch(() => recent.delete(ticker));
    if (recent.size > 500) recent.delete(recent.keys().next().value);
    return promise;
  }

  /** 국내 종목이 목록에 없으면 코스피(.KS)에서 못 찾을 때 코스닥(.KQ)으로 다시 찾는다 */
  async function chartFor(symbol) {
    const ticker = yahooSymbol(symbol);
    try {
      return await chart(ticker);
    } catch (error) {
      if (symbol.market === "KR" && !findCatalogEntry(symbol) && ticker.endsWith(".KS")) return chart(`${symbol.code}.KQ`);
      throw error;
    }
  }

  return {
    label: "Yahoo Finance",
    isDemo: false,
    // 1시간마다 새로 묻는다 (비공식 주소라 요청을 아낀다)
    cacheMs: HOUR,
    note: "Yahoo Finance 비공식 시세 · 1시간마다 갱신 · 국내 약 20분 지연",

    async getQuote(symbol) {
      const data = await chartFor(symbol);
      const q = quoteFromChart(data);
      return {
        symbol,
        name: findCatalogEntry(symbol)?.name ?? data.meta.shortName ?? data.meta.longName ?? symbol.code,
        price: q.price,
        change: q.change,
        changePercent: q.changePercent,
        volume: q.volume,
      };
    },

    async getDailyCandles(symbol) {
      return (await chartFor(symbol)).candles;
    },

    async getIndices() {
      return Promise.all(
        YAHOO_INDICES.map(async (index) => {
          const data = await chart(index.ticker);
          const q = quoteFromChart(data);
          return {
            id: index.id,
            name: index.name,
            market: index.market,
            proxy: null,
            value: q.price,
            change: q.change,
            changePercent: q.changePercent,
            spark: data.candles.slice(-30).map((c) => c.close),
          };
        }),
      );
    },

    async getIndexCandles(id) {
      const index = YAHOO_INDICES.find((i) => i.id === id);
      if (!index) return null;
      return (await chart(index.ticker)).candles;
    },
  };
}
