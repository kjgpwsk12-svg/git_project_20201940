// 여행 안내 사이트 웹 서버 (외부 패키지 없이 Node.js 기본 기능만 사용)
//  - public/ 폴더의 화면 파일을 제공한다.
//  - /api/<기능> 요청을 한국관광공사 국문 관광정보 API(KorService2)로 중계한다.
//    인증키는 서버(.env)에만 두고 브라우저에는 보내지 않는다.
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3100;
const PUBLIC_DIR = path.join(__dirname, "public");

// ---------- .env 에서 인증키 읽기 ----------
function loadEnv() {
  try {
    return Object.fromEntries(
      fs.readFileSync(path.join(__dirname, ".env"), "utf8")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#") && line.includes("="))
        .map((line) => {
          const i = line.indexOf("=");
          return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
        })
    );
  } catch (e) {
    return {};
  }
}
const ENV = loadEnv();
const API_KEY = process.env.TOUR_API_KEY || ENV.TOUR_API_KEY || "";
const API_BASE = "https://apis.data.go.kr/B551011/KorService2";

// ---------- 허용하는 기능과 넘길 수 있는 값 ----------
// ttl: 같은 요청을 다시 부르지 않고 기억해 두는 시간(밀리초). 하루 호출 한도를 아끼기 위함.
const HOUR = 60 * 60 * 1000;
const LIST_PARAMS = ["numOfRows", "pageNo", "arrange", "contentTypeId", "lDongRegnCd", "lDongSignguCd", "lclsSystm1", "lclsSystm2", "lclsSystm3"];
const ROUTES = {
  ldongCode2: { allowed: ["lDongRegnCd", "numOfRows", "pageNo"], ttl: 24 * HOUR },
  areaBasedList2: { allowed: LIST_PARAMS, ttl: 3 * HOUR },
  searchKeyword2: { allowed: LIST_PARAMS.concat("keyword"), ttl: 3 * HOUR },
  searchFestival2: { allowed: LIST_PARAMS.concat("eventStartDate", "eventEndDate"), ttl: 3 * HOUR },
  locationBasedList2: { allowed: ["numOfRows", "pageNo", "arrange", "contentTypeId", "mapX", "mapY", "radius"], ttl: 3 * HOUR },
  detailCommon2: { allowed: ["contentId"], ttl: 24 * HOUR },
  detailIntro2: { allowed: ["contentId", "contentTypeId"], ttl: 24 * HOUR },
  detailInfo2: { allowed: ["contentId", "contentTypeId"], ttl: 24 * HOUR },
  detailImage2: { allowed: ["contentId", "imageYN", "numOfRows", "pageNo"], ttl: 24 * HOUR }
};
const cache = new Map();
const CACHE_MAX = 500;

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

function fetchText(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 15000 }, (r) => {
      let body = "";
      r.setEncoding("utf8");
      r.on("data", (c) => (body += c));
      r.on("end", () => resolve({ status: r.statusCode, body }));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

async function handleApi(req, res, url) {
  const name = url.pathname.slice("/api/".length);
  const route = ROUTES[name];
  if (!route) return sendJson(res, 404, { error: "없는 기능입니다." });
  if (!API_KEY) return sendJson(res, 500, { error: "서버에 TOUR_API_KEY가 설정되지 않았습니다. .env 파일을 확인하세요." });

  // 허용된 값만, 짧은 문자열로만 넘긴다
  const params = new URLSearchParams();
  for (const key of route.allowed) {
    const v = url.searchParams.get(key);
    if (v != null && v !== "" && v.length <= 100) params.set(key, v);
  }
  if (!params.has("numOfRows") && name !== "detailCommon2") params.set("numOfRows", "20");
  const n = Number(params.get("numOfRows"));
  if (n > 100) params.set("numOfRows", "100");

  const cacheKey = name + "?" + params.toString();
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < route.ttl) return sendJson(res, 200, hit.data);

  const full = `${API_BASE}/${name}?serviceKey=${encodeURIComponent(API_KEY)}&MobileOS=ETC&MobileApp=TravelGuide&_type=json&${params}`;
  try {
    const { status, body } = await fetchText(full);
    let json;
    try {
      json = JSON.parse(body);
    } catch (e) {
      // 키 오류나 호출 한도 초과 때는 XML 오류가 온다
      const msg = (body.match(/<returnAuthMsg>([^<]*)/) || body.match(/<resultMsg>([^<]*)/) || [])[1] || "알 수 없는 응답";
      return sendJson(res, 502, { error: "관광정보 서버 오류: " + msg });
    }
    const header = json.response && json.response.header;
    if (status !== 200 || !header || header.resultCode !== "0000") {
      return sendJson(res, 502, { error: "관광정보 서버 오류: " + ((header && header.resultMsg) || status) });
    }
    const b = json.response.body || {};
    let items = (b.items && b.items.item) || [];
    if (!Array.isArray(items)) items = [items];
    const data = { items, totalCount: b.totalCount || 0, pageNo: b.pageNo || 1, numOfRows: b.numOfRows || items.length };

    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, { at: Date.now(), data });
    sendJson(res, 200, data);
  } catch (e) {
    sendJson(res, 504, { error: "관광정보 서버에 연결하지 못했습니다." });
  }
}

// ---------- 정적 파일 ----------
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon"
};
function serveStatic(res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("없는 파일입니다."); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(buf);
  });
}

http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method !== "GET") { res.writeHead(405); return res.end(); }
  if (url.pathname.startsWith("/api/")) return handleApi(req, res, url);
  serveStatic(res, url.pathname);
}).listen(PORT, () => {
  console.log(`여행 안내 사이트: http://localhost:${PORT}`);
  if (!API_KEY) console.log("주의: .env 에 TOUR_API_KEY 가 없습니다.");
});
