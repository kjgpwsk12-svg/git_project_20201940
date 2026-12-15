// 미니 프로젝트 5개(/apps/...)를 ECONOVA 안에서 함께 서비스하기 위한 설정과 API 중계.
//  - /apps/weather/  빠른 날씨       (외부 공개 API를 브라우저에서 바로 호출, 키 없음)
//  - /apps/movie/    무비노트        → /apps/movie/api/...  KOBIS(영화진흥위원회) + TMDB 중계
//  - /apps/bus/      경기버스 도착 안내 → /apps/bus/api/...    공공데이터포털 경기도 버스 API 중계
//  - /apps/travel/   여행 안내       → /apps/travel/api/... 한국관광공사 TourAPI 중계
//  - /apps/game/     Voxel World     (Three.js 복셀 게임, 서버 API 없음. 원본은 저장소의 voxel-world/ 폴더)
// 인증키는 모두 서버 환경변수(.env)에만 두고 브라우저에는 보내지 않는다.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const HOUR = 60 * 60 * 1000;
const TIMEOUT_MS = 10000;
const CACHE_MAX = 800;

/** 미니 프로젝트 화면 목록 (ECONOVA 메뉴와 각 사이트의 이동 메뉴가 같은 목록을 쓴다) */
export const MINI_APPS = [
  { id: "weather", label: "빠른 날씨", href: "/apps/weather/" },
  { id: "movie", label: "무비노트", href: "/apps/movie/" },
  { id: "bus", label: "경기버스 도착 안내", href: "/apps/bus/" },
  { id: "travel", label: "여행 안내", href: "/apps/travel/" },
  { id: "game", label: "Voxel World", href: "/apps/game/" },
];

/**
 * 미니 프로젝트 전용 보안 정책(CSP).
 * ECONOVA 본 화면은 외부 스크립트를 막지만, 미니 프로젝트는 지도(Leaflet, unpkg)·글꼴(jsDelivr)·
 * 날씨 API(Open-Meteo 등)를 쓰므로 필요한 주소만 열어 준다.
 */
const APPS_CSP = [
  "default-src 'self'",
  "script-src 'self' https://unpkg.com",
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com",
  "font-src 'self' data: https://cdn.jsdelivr.net",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://api.open-meteo.com https://air-quality-api.open-meteo.com https://geocoding-api.open-meteo.com https://api.bigdatacloud.net",
  "frame-ancestors 'none'",
].join("; ");

/**
 * 게임 화면의 importmap(인라인 <script>) 해시. CSP는 인라인 스크립트를 막으므로
 * 이 importmap 내용 하나만 해시로 허용한다. 서버가 켜질 때 파일에서 직접 계산해서
 * 게임의 index.html 을 고쳐도 따로 맞출 필요가 없다.
 */
export function importMapHash(html) {
  // 브라우저는 HTML 을 읽을 때 줄바꿈(CRLF)을 LF 로 바꾼 뒤 해시를 계산하므로 똑같이 맞춘다
  const match = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html.replace(/\r\n?/g, "\n"));
  return match ? `'sha256-${createHash("sha256").update(match[1], "utf8").digest("base64")}'` : "";
}

function readGameImportMapHash() {
  try {
    return importMapHash(readFileSync(new URL("../public/apps/game/index.html", import.meta.url), "utf8"));
  } catch {
    console.error("게임 index.html 을 읽지 못했습니다: /apps/game/ 이 열리지 않을 수 있습니다.");
    return "";
  }
}

/** 게임 전용 보안 정책: Three.js(jsDelivr) 모듈과 importmap 만 추가로 허용한다 */
export function gameCsp(hash = readGameImportMapHash()) {
  return [
    "default-src 'self'",
    `script-src 'self' https://cdn.jsdelivr.net ${hash}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    "connect-src 'self' https://cdn.jsdelivr.net",
    "frame-ancestors 'none'",
  ].join("; ");
}

// ---------- 공통 도우미 ----------

/** 시간 제한이 있는 GET 요청. { status, text } 를 돌려준다 */
async function fetchText(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  return { status: response.status, text: await response.text() };
}

/** 같은 요청을 잠시 기억해 두는 캐시 (외부 API 호출 한도 보호) */
function createCache() {
  const store = new Map();
  return {
    get(key) {
      const hit = store.get(key);
      return hit && hit.expires > Date.now() ? hit.data : undefined;
    },
    set(key, data, ttl) {
      if (store.size >= CACHE_MAX) store.delete(store.keys().next().value);
      store.set(key, { data, expires: Date.now() + ttl });
    },
  };
}

/** 허용된 파라미터만 골라 URLSearchParams 로 만든다. 너무 긴 값이 있으면 null */
function pickParams(query, allowed, maxLength = 100) {
  const params = new URLSearchParams();
  for (const name of allowed) {
    const value = query[name];
    if (value === undefined || value === "") continue;
    if (typeof value !== "string" || value.length > maxLength) return null;
    params.set(name, value);
  }
  return params;
}

// ---------- 무비노트: KOBIS + TMDB ----------

const KOBIS_BASE = "http://www.kobis.or.kr/kobisopenapi/webservice/rest";
const KOBIS_ROUTES = {
  boxoffice: { path: "/boxoffice/searchDailyBoxOfficeList.json", allowed: ["targetDt", "itemPerPage", "multiMovieYn", "repNationCd", "wideAreaCd"], ttl: HOUR / 6 },
  "boxoffice-weekly": { path: "/boxoffice/searchWeeklyBoxOfficeList.json", allowed: ["targetDt", "weekGb", "itemPerPage", "multiMovieYn", "repNationCd", "wideAreaCd"], ttl: HOUR / 2 },
  "movie-info": { path: "/movie/searchMovieInfo.json", allowed: ["movieCd"], ttl: 24 * HOUR },
  "movie-list": { path: "/movie/searchMovieList.json", allowed: ["movieNm", "openStartDt", "openEndDt", "itemPerPage", "curPage", "repNationCd"], ttl: HOUR },
};
const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_ROUTES = {
  "tmdb-search": {
    makePath: () => "/search/movie",
    allowed: ["query", "primary_release_year"],
    fixed: { language: "ko-KR", region: "KR", include_adult: "false" },
  },
  "tmdb-movie": {
    makePath: (query) => (/^\d{1,9}$/.test(query.id ?? "") ? `/movie/${query.id}` : null),
    allowed: [],
    fixed: { language: "ko-KR", append_to_response: "images,videos", include_image_language: "ko,null,en", include_video_language: "ko,en" },
  },
};

function registerMovieApi(app, env, cache) {
  app.get("/apps/movie/api/:name", async (req, res) => {
    const name = req.params.name;

    // TMDB (포스터·줄거리·스틸컷·예고편)
    const tmdb = TMDB_ROUTES[name];
    if (tmdb) {
      if (!env.TMDB_TOKEN) return res.status(503).json({ error: "TMDB_TOKEN_MISSING" });
      const path = tmdb.makePath(req.query);
      const picked = pickParams(req.query, tmdb.allowed);
      if (!path || !picked) return res.status(400).json({ error: "BAD_PARAM" });
      const params = new URLSearchParams({ ...tmdb.fixed, ...Object.fromEntries(picked) });
      const key = `tmdb:${path}?${params}`;
      const hit = cache.get(key);
      if (hit) return res.json(hit);
      try {
        const { status, text } = await fetchText(`${TMDB_BASE}${path}?${params}`, { Authorization: `Bearer ${env.TMDB_TOKEN}`, Accept: "application/json" });
        if (status === 404) return res.status(404).json({ error: "NOT_FOUND" });
        if (status !== 200) return res.status(502).json({ error: "UPSTREAM_ERROR", status });
        const data = JSON.parse(text);
        cache.set(key, data, 24 * HOUR);
        return res.json(data);
      } catch {
        return res.status(504).json({ error: "TIMEOUT" });
      }
    }

    // KOBIS (박스오피스·영화 목록·영화 상세)
    const kobis = KOBIS_ROUTES[name];
    if (!kobis) return res.status(404).json({ error: "NOT_FOUND" });
    if (!env.KOBIS_KEY) return res.status(503).json({ error: "KOBIS_KEY_MISSING" });
    const params = pickParams(req.query, kobis.allowed, 60);
    if (!params) return res.status(400).json({ error: "BAD_PARAM" });
    const key = `kobis:${kobis.path}?${params}`;           // 인증키는 캐시 이름에 넣지 않는다
    const hit = cache.get(key);
    if (hit) return res.json(hit);
    params.set("key", env.KOBIS_KEY);
    try {
      const { status, text } = await fetchText(`${KOBIS_BASE}${kobis.path}?${params}`);
      if (status !== 200) return res.status(502).json({ error: "UPSTREAM_ERROR", status });
      const data = JSON.parse(text);
      if (data.faultInfo) return res.status(502).json({ error: "KOBIS_ERROR", message: data.faultInfo.message });
      cache.set(key, data, kobis.ttl);
      return res.json(data);
    } catch {
      return res.status(504).json({ error: "TIMEOUT" });
    }
  });
}

// ---------- 여행 안내: 한국관광공사 TourAPI ----------

const TOUR_BASE = "https://apis.data.go.kr/B551011/KorService2";
const TOUR_LIST_PARAMS = ["numOfRows", "pageNo", "arrange", "contentTypeId", "lDongRegnCd", "lDongSignguCd", "lclsSystm1", "lclsSystm2", "lclsSystm3"];
const TOUR_ROUTES = {
  ldongCode2: { allowed: ["lDongRegnCd", "numOfRows", "pageNo"], ttl: 24 * HOUR },
  areaBasedList2: { allowed: TOUR_LIST_PARAMS, ttl: 3 * HOUR },
  searchKeyword2: { allowed: [...TOUR_LIST_PARAMS, "keyword"], ttl: 3 * HOUR },
  searchFestival2: { allowed: [...TOUR_LIST_PARAMS, "eventStartDate", "eventEndDate"], ttl: 3 * HOUR },
  locationBasedList2: { allowed: ["numOfRows", "pageNo", "arrange", "contentTypeId", "mapX", "mapY", "radius"], ttl: 3 * HOUR },
  detailCommon2: { allowed: ["contentId"], ttl: 24 * HOUR },
  detailIntro2: { allowed: ["contentId", "contentTypeId"], ttl: 24 * HOUR },
  detailInfo2: { allowed: ["contentId", "contentTypeId"], ttl: 24 * HOUR },
  detailImage2: { allowed: ["contentId", "imageYN", "numOfRows", "pageNo"], ttl: 24 * HOUR },
};

function registerTravelApi(app, env, cache) {
  app.get("/apps/travel/api/:name", async (req, res) => {
    const name = req.params.name;
    const route = TOUR_ROUTES[name];
    if (!route) return res.status(404).json({ error: "없는 기능입니다." });
    if (!env.TOUR_API_KEY) return res.status(500).json({ error: "서버에 TOUR_API_KEY가 설정되지 않았습니다. .env 파일을 확인하세요." });

    const params = new URLSearchParams();
    for (const key of route.allowed) {
      const value = req.query[key];
      if (typeof value === "string" && value !== "" && value.length <= 100) params.set(key, value);
    }
    if (!params.has("numOfRows") && name !== "detailCommon2") params.set("numOfRows", "20");
    if (Number(params.get("numOfRows")) > 100) params.set("numOfRows", "100");

    const cacheKey = `tour:${name}?${params}`;
    const hit = cache.get(cacheKey);
    if (hit) return res.json(hit);

    const url = `${TOUR_BASE}/${name}?serviceKey=${encodeURIComponent(env.TOUR_API_KEY)}&MobileOS=ETC&MobileApp=TravelGuide&_type=json&${params}`;
    try {
      const { status, text } = await fetchText(url);
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        // 키 오류나 호출 한도 초과 때는 XML 오류가 온다
        const message = (text.match(/<returnAuthMsg>([^<]*)/) || text.match(/<resultMsg>([^<]*)/) || [])[1] || "알 수 없는 응답";
        return res.status(502).json({ error: "관광정보 서버 오류: " + message });
      }
      const header = json.response?.header;
      if (status !== 200 || !header || header.resultCode !== "0000") {
        return res.status(502).json({ error: "관광정보 서버 오류: " + (header?.resultMsg || status) });
      }
      const body = json.response.body || {};
      let items = body.items?.item || [];
      if (!Array.isArray(items)) items = [items];
      const data = { items, totalCount: body.totalCount || 0, pageNo: body.pageNo || 1, numOfRows: body.numOfRows || items.length };
      cache.set(cacheKey, data, route.ttl);
      return res.json(data);
    } catch {
      return res.status(504).json({ error: "관광정보 서버에 연결하지 못했습니다." });
    }
  });
}

// ---------- 경기버스 도착 안내: 공공데이터포털 경기도 버스 API ----------

const BUS_BASE = "https://apis.data.go.kr/6410000";
// 허용하는 서비스/기능과 넘길 수 있는 값. ttl: 도착 정보는 실시간이라 짧게
const BUS_ROUTES = {
  "busstationservice/v2/getBusStationListv2": { allowed: ["keyword"], ttl: 24 * HOUR },
  "busstationservice/v2/getBusStationAroundListv2": { allowed: ["x", "y"], ttl: HOUR },
  "busstationservice/v2/busStationInfov2": { allowed: ["stationId"], ttl: 24 * HOUR },
  "busstationservice/v2/getBusStationViaRouteListv2": { allowed: ["stationId"], ttl: 6 * HOUR },
  "busarrivalservice/v2/getBusArrivalListv2": { allowed: ["stationId"], ttl: 15 * 1000 },
  "buslocationservice/v2/getBusLocationListv2": { allowed: ["routeId"], ttl: 15 * 1000 },
};

function registerBusApi(app, env, cache) {
  app.get("/apps/bus/api/:service/:version/:operation", async (req, res) => {
    const name = `${req.params.service}/${req.params.version}/${req.params.operation}`;
    const route = BUS_ROUTES[name];
    if (!route) return res.status(404).json({ error: "없는 기능입니다." });
    if (!env.BUS_SERVICE_KEY) return res.status(503).json({ error: "서버에 BUS_SERVICE_KEY가 설정되지 않았습니다." });
    const params = pickParams(req.query, route.allowed);
    if (!params) return res.status(400).json({ error: "BAD_PARAM" });
    params.set("format", "json");

    const cacheKey = `bus:${name}?${params}`;
    const hit = cache.get(cacheKey);
    if (hit) return res.json(hit);
    try {
      const { status, text } = await fetchText(`${BUS_BASE}/${name}?serviceKey=${encodeURIComponent(env.BUS_SERVICE_KEY)}&${params}`);
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        return res.status(502).json({ error: "버스 정보 서버 응답을 읽지 못했습니다." });
      }
      // 키·한도 오류 응답도 화면이 알맞은 안내를 하도록 그대로 넘긴다 (정상 응답만 캐시)
      if (status === 200 && !data.OpenAPI_ServiceResponse) cache.set(cacheKey, data, route.ttl);
      return res.status(status === 200 ? 200 : 502).json(data);
    } catch {
      return res.status(504).json({ error: "버스 정보 서버에 연결하지 못했습니다." });
    }
  });
}

/**
 * 미니 프로젝트를 앱에 등록한다. ECONOVA 의 공통 보안 헤더 미들웨어 뒤, 정적 파일 제공 앞에서 호출한다.
 */
export function registerMiniApps(app, env = process.env) {
  // /apps 아래에서만 보안 정책을 미니 프로젝트용으로 바꾼다
  const GAME_CSP = gameCsp();
  app.use("/apps", (req, res, next) => {
    // req.path 는 /apps 뒤의 주소 (/game, /game/, /game/src/...)
    const isGame = req.path === "/game" || req.path.startsWith("/game/");
    res.set("Content-Security-Policy", isGame ? GAME_CSP : APPS_CSP);
    next();
  });
  const cache = createCache();
  registerMovieApi(app, env, cache);
  registerTravelApi(app, env, cache);
  registerBusApi(app, env, cache);
  // /apps/<id>/api/ 아래 없는 주소는 JSON 404 (화면 404 페이지 대신)
  app.use("/apps/:app/api", (req, res) => res.status(404).json({ error: "없는 API입니다." }));
}
