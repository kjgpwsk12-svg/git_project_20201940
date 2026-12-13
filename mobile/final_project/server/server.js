// 이코노바 서버: 정적 파일 제공 + 시세·뉴스 API + 공개 설정
// API 키는 서버에만 두고, 브라우저는 이 서버의 /api만 호출한다.
import { timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import { NEWS_TOPICS, cleanNewsQuery, findTopic } from "../shared/news-topics.js";
import { mergeQuote } from "../shared/live.js";
import { marketStatus } from "../shared/market-hours.js";
import { toMarketLocal } from "../shared/news-markers.js";
import { buildSnapshot } from "../shared/snapshot.js";
import { CATALOG, findCatalogEntry, parseSymbolId, symbolId } from "../shared/symbols.js";
import { createMarketService } from "./market.js";
import { createOgImageFinder, isPublicHttpUrl } from "./og-image.js";
import { aiConfigFromEnv, createAiService } from "./ai.js";
import { registerMiniApps } from "./apps.js";

const root = (path) => fileURLToPath(new URL(path, import.meta.url));
const MAX_QUOTE_IDS = 60;
const MAX_NEWS_IMAGE_URLS = 40;

/**
 * 배포 시 접근 제한. SITE_PASSWORD가 있으면 HTTP 기본 인증을 요구한다.
 * 시세 API 키가 개인 증권 계좌에 묶여 있어, 공개해 두면 다른 사람이 호출 한도를 쓸 수 있다.
 */
function basicAuth(password) {
  const expected = Buffer.from(password);
  return (req, res, next) => {
    const header = req.get("authorization") ?? "";
    if (header.startsWith("Basic ")) {
      const decoded = Buffer.from(header.slice(6), "base64").toString();
      const given = Buffer.from(decoded.slice(decoded.indexOf(":") + 1));
      if (given.length === expected.length && timingSafeEqual(given, expected)) return next();
    }
    res.set("WWW-Authenticate", 'Basic realm="econova", charset="UTF-8"').status(401).send("인증이 필요합니다");
  };
}

/** Supabase 공개 설정. anon 키는 공개용이며 데이터 보호는 RLS가 담당한다. service_role 키는 절대 내보내지 않는다. */
export function supabaseConfigFromEnv(env = process.env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return null;
  try {
    return { url: new URL(env.SUPABASE_URL).origin, anonKey: env.SUPABASE_ANON_KEY };
  } catch {
    console.error("SUPABASE_URL 형식이 올바르지 않습니다:", env.SUPABASE_URL);
    return null;
  }
}

export function createApp(
  service = createMarketService(),
  env = process.env,
  imageFinder = createOgImageFinder(),
  ai = aiConfigFromEnv(env) ? createAiService(aiConfigFromEnv(env)) : null,
) {
  const app = express();
  app.disable("x-powered-by");
  const supabase = supabaseConfigFromEnv(env);
  const supabaseConnect = supabase ? ` ${supabase.url} ${supabase.url.replace(/^http/, "ws")}` : "";

  if (env.SITE_PASSWORD) app.use(basicAuth(env.SITE_PASSWORD));

  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy":
        `default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'${supabaseConnect}; frame-ancestors 'none'`,
    });
    next();
  });

  // 미니 프로젝트 4개(/apps/...): 전용 보안 정책 + 영화·버스·여행 API 중계
  registerMiniApps(app, env);

  // 정적 파일: 화면(public), 공용 모듈(shared), 차트 라이브러리
  app.use(express.static(root("../public"), { extensions: ["html"] }));
  app.use("/shared", express.static(root("../shared")));
  // 외부 라이브러리와 글꼴은 node_modules에서 직접 제공한다 (CDN 없음)
  const vendor = {
    "lightweight-charts.mjs": ["text/javascript", "../node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.mjs"],
    "supabase.js": ["text/javascript", "../node_modules/@supabase/supabase-js/dist/umd/supabase.js"],
    "PretendardVariable.woff2": ["font/woff2", "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2"],
    "leaflet.mjs": ["text/javascript", "../node_modules/leaflet/dist/leaflet-src.esm.js"],
    "leaflet.css": ["text/css", "../node_modules/leaflet/dist/leaflet.css"],
  };
  app.get("/vendor/:file", (req, res, next) => {
    const entry = vendor[req.params.file];
    if (!entry) return next();
    res.type(entry[0]).sendFile(root(entry[1]), { maxAge: "7d" });
  });

  app.get("/api/status", (req, res) => {
    res.json({ ...service.status(), aiLabel: ai?.label ?? null });
  });

  app.get("/api/config", (req, res) => {
    res.json({ supabase });
  });

  app.get("/api/indices", async (req, res) => {
    try {
      res.json(await service.getIndices());
    } catch (error) {
      console.error("[api/indices]", error.message);
      res.status(502).json({ error: "주요 지수를 불러오지 못했어요." });
    }
  });

  /** 지수 일봉 (경제 홈 차트) */
  app.get("/api/indices/:id/candles", async (req, res) => {
    const request = service.getIndexCandles(req.params.id);
    if (!request) return res.status(501).json({ error: "지수 차트는 아직 연동되지 않았어요." });
    try {
      const result = await request;
      if (!result.value) return res.status(404).json({ error: "없는 지수예요." });
      res.json(result);
    } catch (error) {
      console.error("[api/indices/candles]", error.message);
      res.status(502).json({ error: "지수 차트를 불러오지 못했어요." });
    }
  });

  /** 주요 경제 지표. 연동 전이면 available: false */
  app.get("/api/indicators", async (req, res) => {
    const request = service.getIndicators();
    if (!request) return res.json({ available: false });
    try {
      res.json({ available: true, ...(await request) });
    } catch (error) {
      console.error("[api/indicators]", error.message);
      res.status(502).json({ error: "경제 지표를 불러오지 못했어요." });
    }
  });

  /** 지표 하나의 10년 기록 GET /api/indicators/US10Y/history */
  app.get("/api/indicators/:id/history", async (req, res) => {
    const id = String(req.params.id);
    if (!/^[A-Z0-9]{2,12}$/.test(id)) return res.status(400).json({ error: "지표 이름이 올바르지 않아요." });
    try {
      res.json(await service.getIndicatorHistory(id));
    } catch (error) {
      if (error.status === 404) return res.status(404).json({ error: error.message });
      console.error("[api/indicators/history]", error.message);
      res.status(502).json({ error: "지표 기록을 불러오지 못했어요." });
    }
  });

  /** 시장 뉴스 GET /api/market-news?topic=kr&q=검색어. 뉴스 공급자가 없으면 available: false */
  app.get("/api/market-news", async (req, res) => {
    const topic = findTopic(String(req.query.topic ?? "all")).id;
    const query = cleanNewsQuery(req.query.q);
    const request = service.getMarketNews({ topic, query });
    if (!request) return res.json({ available: false });
    try {
      res.json({ available: true, ...(await request) });
    } catch (error) {
      console.error("[api/market-news]", error.message);
      res.status(502).json({ error: "뉴스를 불러오지 못했어요." });
    }
  });

  /**
   * 기사 대표 사진 POST /api/news-images { urls: [기사 주소…] } → { images: { 기사 주소: 사진 주소 | null } }
   * 언론사 기사 페이지의 공유용 사진(og:image) 주소만 알려 주고, 사진은 브라우저가 언론사에서 바로 받는다.
   */
  app.post("/api/news-images", express.json({ limit: "64kb" }), async (req, res) => {
    const urls = Array.isArray(req.body?.urls) ? req.body.urls.filter((u) => typeof u === "string" && u.length <= 2000).slice(0, MAX_NEWS_IMAGE_URLS) : [];
    try {
      res.json({ images: await imageFinder.findMany(urls) });
    } catch (error) {
      console.error("[api/news-images]", error.message);
      res.json({ images: {} });
    }
  });

  // ----- AI 요약 (GEMINI_API_KEY가 있을 때만) -----
  const aiError = (res, error, where) => {
    if (error.code !== "limit") console.error(`[${where}]`, error.message);
    res.status(error.code === "limit" || error.code === "busy" ? 429 : 502).json({ error: error.message || "AI 요약을 만들지 못했어요." });
  };

  /** 기사 AI 요약 POST /api/news-summary { url, title } → { available, summary: { oneLine, points[] } | null } */
  app.post("/api/news-summary", express.json({ limit: "8kb" }), async (req, res) => {
    if (!ai) return res.json({ available: false });
    const url = typeof req.body?.url === "string" ? req.body.url.slice(0, 2000) : "";
    const title = typeof req.body?.title === "string" ? req.body.title.slice(0, 300) : "";
    const alt = typeof req.body?.altUrl === "string" ? req.body.altUrl.slice(0, 2000) : "";
    // 다시 읽을 주소는 네이버 뉴스 기사 페이지만 받는다
    const altUrl = /^https:\/\/n\.news\.naver\.com\//.test(alt) ? alt : null;
    if (!isPublicHttpUrl(url)) return res.status(400).json({ error: "기사 주소가 올바르지 않아요." });
    try {
      res.json({ available: true, summary: await ai.summarizeArticle({ url, title, altUrl }) });
    } catch (error) {
      aiError(res, error, "api/news-summary");
    }
  });

  /** 뉴스 AI 브리핑 GET /api/news-briefing?topic=all → { available, briefing } (주제별 30분마다 새로 만든다) */
  app.get("/api/news-briefing", async (req, res) => {
    const status = service.status();
    // 데모 기사로는 만들지 않는다 (AI 호출만 쓰고 의미가 없다)
    if (!ai || !status.marketNewsLabel || status.marketNewsLabel === "데모 뉴스") return res.json({ available: false });
    const topic = findTopic(String(req.query.topic ?? "all")).id;
    try {
      const briefing = await ai.briefing(topic, async () => (await service.getMarketNews({ topic }))?.value ?? []);
      res.json({ available: true, topic, briefing });
    } catch (error) {
      aiError(res, error, "api/news-briefing");
    }
  });

  /**
   * AI 경제 동향·전망 GET /api/economy-outlook
   * 분야별 시장 뉴스(주제마다 10건) + 경제 지표 숫자를 함께 보고 정리한다. 1시간에 한 번 새로 만든다.
   */
  app.get("/api/economy-outlook", async (req, res) => {
    const status = service.status();
    if (!ai || !status.marketNewsLabel || status.marketNewsLabel === "데모 뉴스") return res.json({ available: false });
    try {
      const result = await ai.outlook(async () => {
        const topics = NEWS_TOPICS.filter((t) => t.id !== "all");
        const lists = await Promise.all(topics.map((t) => service.getMarketNews({ topic: t.id })?.then((r) => r.value.slice(0, 10)).catch(() => []) ?? []));
        const seen = new Set();
        const items = lists.flat().filter((n) => {
          const key = n.url ?? n.title;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        let indicators = [];
        try {
          const data = await service.getIndicators();
          indicators = (data?.value ?? [])
            .filter((d) => !d.error && d.value != null)
            .map((d) => ({ name: d.name, value: d.value, unit: d.unit ?? "", date: d.date, change: d.change ?? null }));
        } catch {
          // 지표 없이 기사만으로 정리한다
        }
        return { items, indicators };
      });
      res.json({ available: true, outlook: result });
    } catch (error) {
      aiError(res, error, "api/economy-outlook");
    }
  });

  /** AI 종목 뉴스 요약 GET /api/stocks/:id/news-summary → { available, summary } (종목마다 1시간에 한 번) */
  app.get("/api/stocks/:id/news-summary", async (req, res) => {
    const symbol = parseSymbolId(req.params.id);
    if (!symbol) return res.status(404).json({ error: "종목 주소가 올바르지 않아요." });
    if (!ai) return res.json({ available: false });
    const entry = findCatalogEntry(symbol);
    const name = entry?.name ?? symbol.code;
    const koreanName = entry?.aliases?.split(/[,\s]+/).find(Boolean) ?? name;
    const source = service.stockNewsForAiSource(symbol);
    if (!source) return res.json({ available: false });
    try {
      // 기사는 요약을 새로 만들 때만 불러온다 (1시간 동안은 기억한 요약을 쓴다)
      const summary = await ai.stockNews({ id: symbolId(symbol), name: symbol.market === "US" ? `${name}(${koreanName})` : name }, async () => {
        return (await service.getStockNewsForAi(symbol, name, koreanName)).value;
      });
      res.json({ available: true, summary, source });
    } catch (error) {
      aiError(res, error, "api/stocks/news-summary");
    }
  });

  /** GET /api/quotes?ids=KR.005930,US.NAS.AAPL */
  app.get("/api/quotes", async (req, res) => {
    const symbols = String(req.query.ids ?? "")
      .split(",")
      .map((id) => parseSymbolId(id.trim()))
      .filter(Boolean)
      .slice(0, MAX_QUOTE_IDS);

    // 시세 API의 초당 호출 제한 때문에 순차로 조회한다. 결과는 서버 캐시에 남는다.
    const results = [];
    for (const symbol of symbols) {
      const id = symbolId(symbol);
      try {
        const { value, fetchedAt, stale } = await service.getQuote(symbol);
        results.push({ id, quote: value, fetchedAt, stale });
      } catch (error) {
        console.error(`[api/quotes] ${id}`, error.message);
        results.push({ id, quote: null, fetchedAt: null, stale: false });
      }
    }
    res.json({ results });
  });

  /**
   * 종목 상태 요약 (알림 조건 확인, 종목 스크리너). ids=catalog면 주요 종목 전체.
   * 일봉에 최신 현재가를 반영한 뒤 RSI·추세선·예측 확률 등을 계산한다. 같은 입력이면 계산 결과를 재사용한다.
   */
  const snapshotMemo = new Map();
  // 주요 종목 전체(스크리너)는 여러 화면이 1분마다 부르므로 응답을 30초 동안 통째로 재사용한다
  let catalogResponse = null;
  app.get("/api/snapshots", async (req, res) => {
    const raw = String(req.query.ids ?? "");
    if (raw === "catalog" && catalogResponse && Date.now() - catalogResponse.at < 30_000) return res.json(catalogResponse.body);
    const symbols =
      raw === "catalog"
        ? CATALOG.map((e) => e.symbol)
        : raw
            .split(",")
            .map((id) => parseSymbolId(id.trim()))
            .filter(Boolean)
            .slice(0, MAX_QUOTE_IDS);

    const results = [];
    for (const symbol of symbols) {
      const id = symbolId(symbol);
      try {
        const candles = await service.getDailyCandles(symbol);
        const quote = await service.getQuote(symbol).catch(() => null);
        const now = new Date();
        const today = toMarketLocal(now.toISOString(), symbol.market).date;
        // 예전 시세(stale)로 오늘 봉을 만들지 않는다
        const merged = (quote && !quote.stale && mergeQuote(candles.value, quote.value, today, marketStatus(symbol.market, now).state === "open")) ?? candles.value;
        const key = `${id}:${candles.fetchedAt}:${merged.at(-1)?.date}:${merged.at(-1)?.close}:${merged.at(-1)?.volume}`;
        if (snapshotMemo.get(id)?.key !== key) snapshotMemo.set(id, { key, snapshot: buildSnapshot(merged) });
        results.push({
          id,
          market: symbol.market,
          name: quote?.value?.name ?? findCatalogEntry(symbol)?.name ?? symbol.code,
          snapshot: snapshotMemo.get(id).snapshot,
          fetchedAt: quote?.fetchedAt ?? candles.fetchedAt,
        });
      } catch (error) {
        console.error(`[api/snapshots] ${id}`, error.message);
        results.push({ id, market: symbol.market, name: findCatalogEntry(symbol)?.name ?? symbol.code, snapshot: null, fetchedAt: null });
      }
    }
    if (raw === "catalog") catalogResponse = { at: Date.now(), body: { results } };
    res.json({ results });
  });

  /** 종목 상세: 시세, 일봉, 뉴스 */
  /** 종목 일봉만 (종목 비교·포트폴리오 분석). 뉴스를 부르지 않아 가볍다 */
  app.get("/api/stocks/:id/candles", async (req, res) => {
    const symbol = parseSymbolId(req.params.id);
    if (!symbol) return res.status(404).json({ error: "종목 주소가 올바르지 않아요." });
    try {
      res.json(await service.getDailyCandles(symbol));
    } catch (error) {
      console.error(`[api/stocks/candles] ${symbolId(symbol)}`, error.message);
      res.status(502).json({ error: `${symbol.code} 시세를 불러오지 못했어요.` });
    }
  });

  app.get("/api/stocks/:id", async (req, res) => {
    const symbol = parseSymbolId(req.params.id);
    if (!symbol) return res.status(404).json({ error: "종목 주소가 올바르지 않아요." });

    let quote, candles;
    try {
      [quote, candles] = await Promise.all([service.getQuote(symbol), service.getDailyCandles(symbol)]);
    } catch (error) {
      console.error(`[api/stocks] ${symbolId(symbol)}`, error.message);
      return res.status(502).json({ error: `${symbol.code} 시세를 불러오지 못했어요. 종목 코드를 확인하거나 잠시 후 다시 시도해 주세요.` });
    }

    let news = [];
    let newsUnavailable = null;
    const newsRequest = service.getNews(symbol, quote.value.name);
    if (!newsRequest) {
      newsUnavailable = `${symbol.market === "KR" ? "네이버 검색" : "Finnhub"} API 키가 설정되지 않아 뉴스를 표시하지 않아요.`;
    } else {
      try {
        news = (await newsRequest).value;
      } catch (error) {
        console.error(`[api/stocks] ${symbolId(symbol)} 뉴스`, error.message);
        newsUnavailable = "뉴스를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
      }
    }

    res.json({ symbol, quote, candles, news, newsUnavailable, status: service.status() });
  });

  app.use("/api", (req, res) => res.status(404).json({ error: "없는 API입니다." }));
  app.use((req, res) => res.status(404).sendFile(root("../public/404.html")));

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const service = createMarketService();
  createApp(service).listen(port, (error) => {
    // Express 5는 포트 사용 중 같은 오류를 콜백으로 넘긴다
    if (error) {
      console.error(`서버를 시작하지 못했습니다 (포트 ${port}): ${error.message}`);
      process.exit(1);
    }
    const { isDemo, marketLabel } = service.status();
    console.log(`이코노바 실행 중: http://localhost:${port}`);
    console.log(`  시세: ${marketLabel}${isDemo ? " (API 키 없음)" : ""}`);
    console.log(`  로그인: ${supabaseConfigFromEnv() ? "Supabase 연결됨" : "미설정 (SUPABASE_URL, SUPABASE_ANON_KEY 필요)"}`);
  });
}
