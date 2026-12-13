// 기사 대표 사진: 언론사 기사 페이지의 공유용 사진(og:image)을 찾는다.
// 링크 미리보기(카톡·SNS)에 쓰이는 그 사진이다. 사진은 언론사 서버에서 바로 보여 주고(우리 서버로 복사하지 않음),
// 찾은 사진 주소만 하루 동안 기억해 같은 기사를 다시 열 때 언론사 페이지를 또 읽지 않는다.

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 3000;
const TIMEOUT_MS = 4000;
const MAX_BYTES = 300_000; // <head>만 보면 되므로 앞부분만 읽는다
const CONCURRENCY = 6;

/** 사설·내부 주소로는 요청하지 않는다 (서버가 내부망을 대신 읽는 일을 막는다) */
export function isPublicHttpUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== "80" && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || host === "localhost") return false;
  // IP 주소로 된 주소는 받지 않는다 (언론사는 도메인을 쓴다)
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) return false;
  return true;
}

const decode = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x2F;|&#47;/gi, "/");

/** HTML에서 대표 사진 주소를 찾는다. 상대 주소는 기사 주소 기준으로 바꾸고, https 사진만 쓴다 */
export function extractOgImage(html, pageUrl) {
  const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
  const wanted = ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"];
  const found = {};
  for (const tag of metas) {
    const attr = (name) => {
      const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
      return m ? (m[2] ?? m[3] ?? m[4] ?? "").trim() : null;
    };
    const key = (attr("property") ?? attr("name") ?? "").toLowerCase();
    const content = attr("content");
    if (wanted.includes(key) && content && !found[key]) found[key] = decode(content);
  }
  for (const key of wanted) {
    if (!found[key]) continue;
    try {
      const url = new URL(found[key], pageUrl);
      // 사이트가 https라 http 사진은 브라우저가 막는다. 같은 주소의 https로 바꿔 본다
      if (url.protocol === "http:") url.protocol = "https:";
      if (url.protocol === "https:" && isPublicHttpUrl(url.href)) return url.href;
    } catch {
      // 다음 후보
    }
  }
  return null;
}

/** 응답의 앞부분만 글자로 읽는다 (stopAtHead면 </head>까지) */
async function readHead(res, maxBytes = MAX_BYTES, stopAtHead = true) {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let size = 0;
  while (size < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    // </head>까지 읽었으면 멈춘다
    if (stopAtHead && Buffer.from(value).includes("</head>")) break;
  }
  reader.cancel().catch(() => {});
  const bytes = Buffer.concat(chunks);
  // 한국 언론사 중 EUC-KR 페이지가 있다. 메타 태그 주소는 영문이라 대부분 그대로 읽힌다
  const charset = /charset=["']?(euc-kr|ks_c_5601-1987|cp949)/i.test(res.headers.get("content-type") ?? "") || /charset=["']?(euc-kr|ks_c_5601-1987|cp949)/i.test(bytes.subarray(0, 2048).toString("latin1"))
    ? "euc-kr"
    : "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

/**
 * 공개 웹 페이지의 HTML을 읽는다. 다른 주소로 넘기면 직접 따라가며 매번 주소를 확인한다 (최대 3번).
 * @returns {Promise<{ html: string, url: string } | null>}
 */
export async function fetchPublicHtml(pageUrl, { fetchImpl = (...a) => fetch(...a), maxBytes = MAX_BYTES, stopAtHead = true, timeoutMs = TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let url = pageUrl;
    for (let hop = 0; hop < 4; hop++) {
      if (!isPublicHttpUrl(url)) return null;
      const res = await fetchImpl(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; EconovaLinkPreview/1.0)", Accept: "text/html,application/xhtml+xml" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = new URL(res.headers.get("location"), url).href;
        continue;
      }
      if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "html")) return null;
      return { html: await readHead(res, maxBytes, stopAtHead), url };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {{ fetchImpl?: typeof fetch, now?: () => number }} [options]
 */
export function createOgImageFinder({ fetchImpl = (...a) => fetch(...a), now = () => Date.now() } = {}) {
  const cache = new Map(); // 기사 주소 → { image, at }
  const pending = new Map();

  async function load(pageUrl) {
    const page = await fetchPublicHtml(pageUrl, { fetchImpl });
    return page ? extractOgImage(page.html, page.url) : null;
  }

  function find(pageUrl) {
    const hit = cache.get(pageUrl);
    if (hit && now() - hit.at < TTL_MS) return Promise.resolve(hit.image);
    if (pending.has(pageUrl)) return pending.get(pageUrl);
    const p = load(pageUrl).then((image) => {
      pending.delete(pageUrl);
      if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value);
      cache.set(pageUrl, { image, at: now() });
      return image;
    });
    pending.set(pageUrl, p);
    return p;
  }

  /** 여러 기사를 동시에 최대 CONCURRENCY개씩 찾는다. 결과: { 기사 주소: 사진 주소 | null } */
  async function findMany(urls) {
    const out = {};
    const queue = [...new Set(urls)].filter(isPublicHttpUrl);
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
        while (queue.length) {
          const url = queue.shift();
          out[url] = await find(url);
        }
      }),
    );
    return out;
  }

  return { find, findMany };
}
