// 공급자 선택과 캐시를 묶은 데이터 서비스
import { symbolId } from "../shared/symbols.js";
import { cached, deduped } from "./cache.js";
import { demoMarketData, demoNewsProvider } from "./providers/demo.js";
import { createKisProvider, kisConfigFromEnv } from "./providers/kis.js";
import { createYahooProvider } from "./providers/yahoo.js";
import { createIndicatorsProvider } from "./providers/indicators.js";
import { createFinnhubNewsProvider, createNaverNewsProvider, naverNewsEndpoint } from "./providers/news.js";

/**
 * 환경 변수에 따라 공급자를 고른다.
 * 시세: KIS → (MARKET_PROVIDER=yahoo면) Yahoo Finance → 데모 순서.
 * 데모 시세면 종목 뉴스도 데모 (가짜 차트에 실제 기사를 짝짓지 않는다).
 * 실제 시세를 쓰는데 뉴스 키가 없으면 해당 시장 뉴스는 비워 둔다 (실제 시세에 가짜 뉴스를 섞지 않는다).
 */
export function createMarketService(env = process.env) {
  const kis = kisConfigFromEnv(env);
  // 시세: KIS 키가 있으면 KIS, 없고 MARKET_PROVIDER=yahoo면 Yahoo Finance(비공식, 1시간 갱신), 둘 다 아니면 데모
  const market = env.market ?? (kis ? createKisProvider(kis) : String(env.MARKET_PROVIDER).toLowerCase() === "yahoo" ? createYahooProvider() : demoMarketData);
  const realMarket = !market.isDemo;
  const naver = naverNewsEndpoint(env);
  const naverNews = naver ? createNaverNewsProvider(naver) : null;
  const news = realMarket
    ? {
        KR: naverNews,
        US: env.FINNHUB_API_KEY ? createFinnhubNewsProvider(env.FINNHUB_API_KEY) : null,
      }
    : { KR: demoNewsProvider, US: demoNewsProvider };
  // AI 종목 뉴스 요약용: 차트와 짝짓지 않으므로 시세 키가 없어도 실제 기사를 쓴다 (국내: 네이버, 해외: Finnhub → 없으면 네이버 한글 이름)
  const finnhubNews = env.FINNHUB_API_KEY ? createFinnhubNewsProvider(env.FINNHUB_API_KEY) : null;
  // 시장 뉴스(뉴스 화면·홈): 시세와 묶이지 않으므로 네이버 키만 있으면 실제 기사를 쓴다
  const marketNews = naverNews ?? (realMarket ? null : demoNewsProvider);

  // 경제 지표: FRED API·한국은행 ECOS API (무료 키). 테스트에서는 env.indicators로 바꿔 끼울 수 있다
  const indicators = env.indicators ?? createIndicatorsProvider({ fredKey: env.FRED_API_KEY, ecosKey: env.ECOS_API_KEY });

  const SECOND = 1000;
  const MINUTE = 60 * SECOND;

  /** 캐시하지 않는 공급자(네이버 검색)는 매번 새로 불러오고, 실패해도 이전 결과를 쓰지 않는다 */
  const newsCached = (provider, key, load) =>
    provider.noCache ? load().then((value) => ({ value, fetchedAt: new Date().toISOString(), stale: false })) : cached(key, 10 * MINUTE, load);

  return {
    status() {
      return {
        isDemo: market.isDemo,
        marketLabel: market.label,
        marketNote: market.note ?? null,
        indicatorsLabel: indicators.available ? indicators.label : null,
        // FRED API를 쓰면 화면에 FRED가 요구하는 비보증 문구를 표시해야 한다
        indicatorsUseFred: Boolean(indicators.usesFred),
        newsLabel: { KR: news.KR?.label ?? null, US: news.US?.label ?? null },
        // 뉴스 화면·홈의 시장 뉴스 출처 (종목 뉴스와 다를 수 있음)
        marketNewsLabel: marketNews?.label ?? null,
        marketNewsCached: Boolean(marketNews && !marketNews.noCache),
      };
    },
    getIndices: () => cached("indices", market.cacheMs ?? MINUTE, () => market.getIndices()),
    /** 지수 일봉. 공급자가 지원하지 않으면 null */
    getIndexCandles(id) {
      if (!market.getIndexCandles) return null;
      return cached(`index-candles:${id}`, market.cacheMs ?? 10 * MINUTE, () => market.getIndexCandles(id));
    },
    /** 경제 지표 요약 (FRED·한국은행). FRED 이용 약관이 저장·캐싱을 금지하므로 보관하지 않는다 */
    getIndicators() {
      if (!indicators.available) return null;
      return deduped("indicators", () => indicators.getIndicators());
    },
    /** 지표 하나의 10년 기록. 알 수 없는 지표면 null */
    getIndicatorHistory(id) {
      return deduped(`indicator-history:${id}`, async () => {
        const points = await indicators.getIndicatorHistory(id);
        if (!points) throw Object.assign(new Error("알 수 없는 지표예요"), { status: 404 });
        return points;
      });
    },
    /** 시장 뉴스. 국내 뉴스 공급자를 쓴다. topic: shared/news-topics.js의 id, query: 검색어 */
    getMarketNews({ topic = "all", query = "" } = {}) {
      const provider = marketNews;
      if (!provider?.getMarketNews) return null;
      return newsCached(provider, `market-news:${topic}:${query}`, () => provider.getMarketNews({ topic, query }));
    },
    getQuote: (symbol) => cached(`quote:${symbolId(symbol)}`, market.cacheMs ?? 30 * SECOND, () => market.getQuote(symbol)),
    getDailyCandles: (symbol) =>
      cached(`candles:${symbolId(symbol)}`, market.cacheMs ?? 10 * MINUTE, () => market.getDailyCandles(symbol)),
    /**
     * AI 요약에 쓸 실제 종목 기사. 공급자가 없으면 null
     * @param {string} koreanName 해외 종목을 네이버에서 찾을 때 쓸 한글 이름 (예: 애플)
     */
    /** AI 종목 요약에 쓸 기사 출처 이름, 없으면 null */
    stockNewsForAiSource(symbol) {
      return (symbol.market === "US" && finnhubNews ? finnhubNews : naverNews)?.label ?? null;
    },
    getStockNewsForAi(symbol, name, koreanName = name) {
      const useFinnhub = symbol.market === "US" && finnhubNews;
      const provider = useFinnhub ? finnhubNews : naverNews;
      if (!provider) return null;
      const query = symbol.market === "US" && !useFinnhub ? koreanName : name;
      return newsCached(provider, `ai-news:${symbolId(symbol)}`, () => provider.getNews(symbol, query));
    },
    /** 뉴스 공급자가 설정되지 않은 시장이면 null */
    getNews(symbol, name) {
      const provider = news[symbol.market];
      if (!provider) return null;
      return newsCached(provider, `news:${symbolId(symbol)}`, () => provider.getNews(symbol, name));
    },
  };
}
