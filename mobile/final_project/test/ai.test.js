import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aiConfigFromEnv, createAiService, extractArticleText, geminiText, parseJsonLoose } from "../server/ai.js";

const ARTICLE = `<html><head><title>t</title><script>var x = "이건 스크립트입니다. 무시해야 합니다.";</script></head>
<body><nav>홈 | 경제 | 정치 | 사회 | 로그인</nav>
<div id="articleBody">코스닥 지수가 외국인과 기관의 동반 매수에 힘입어 5% 넘게 급등했습니다.<br>
이에 따라 한국거래소는 오전 10시 12분 코스닥 시장에 매수 사이드카를 발동했다.<br>
전문가들은 최근 낙폭이 컸던 2차전지와 로봇주를 중심으로 반발 매수가 들어왔다고 분석했다.<br>
시장에서는 정부의 공매도 점검 결과와 자사주 매입 규제 완화 기대가 투자 심리를 끌어올렸다는 해석도 나왔다.<br>
다만 일부 전문가는 단기 급등 이후 변동성이 다시 커질 수 있다며 신중한 접근이 필요하다고 조언했다.<br>
짧은 줄<br>
코스닥 지수가 외국인과 기관의 동반 매수에 힘입어 5% 넘게 급등했습니다.</div>
<footer>Copyright 2026 무단 전재 및 재배포 금지. 모든 권리는 언론사에 있습니다.</footer></body></html>`;

describe("기사 본문 뽑기", () => {
  it("스크립트·메뉴·푸터·짧은 줄·중복 줄을 빼고 문장만 남긴다", () => {
    const text = extractArticleText(ARTICLE);
    assert.equal(text.split("\n").length, 5);
    assert.match(text, /^코스닥 지수가/);
    assert.match(text, /사이드카를 발동했다\./);
    assert.doesNotMatch(text, /스크립트|로그인|무단 전재|짧은 줄/);
  });
  it("글자 수 상한을 넘지 않는다", () => {
    assert.ok(extractArticleText(ARTICLE, 80).length <= 80);
  });
});

describe("Gemini 응답 읽기", () => {
  it("생각 조각은 빼고 글자만, JSON은 코드 블록에 싸여 와도 읽는다", () => {
    const body = { candidates: [{ content: { parts: [{ text: "생각", thought: true }, { text: '```json\n{"a":1}\n```' }] } }] };
    assert.equal(geminiText(body), '```json\n{"a":1}\n```');
    assert.deepEqual(parseJsonLoose(geminiText(body)), { a: 1 });
    assert.deepEqual(parseJsonLoose('설명 {"b":2} 끝'), { b: 2 });
    assert.equal(parseJsonLoose("그냥 글"), null);
  });
  it("키가 없으면 꺼지고, 상한은 기본 300", () => {
    assert.equal(aiConfigFromEnv({}), null);
    assert.deepEqual(aiConfigFromEnv({ GEMINI_API_KEY: "k" }), { apiKey: "k", model: "gemini-3.5-flash-lite", dailyLimit: 300 });
    assert.equal(aiConfigFromEnv({ GEMINI_API_KEY: "k", AI_DAILY_LIMIT: "5", GEMINI_MODEL: "m" }).dailyLimit, 5);
  });
});

/** 기사 페이지와 Gemini를 흉내 낸다 */
function fakeFetch({ article = ARTICLE, reply }) {
  const calls = { page: 0, ai: 0, bodies: [] };
  const fetchImpl = async (url, init) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      calls.ai += 1;
      calls.bodies.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }) };
    }
    calls.page += 1;
    return { ok: true, status: 200, headers: new Headers({ "content-type": "text/html; charset=utf-8" }), body: new Blob([article]).stream() };
  };
  return { calls, fetchImpl };
}

describe("AI 요약 서비스", () => {
  const config = { apiKey: "k", model: "gemini-test", dailyLimit: 2 };

  it("기사 요약: 본문을 보내고 결과를 기억해 같은 기사는 다시 부르지 않는다", async () => {
    const { calls, fetchImpl } = fakeFetch({ reply: { oneLine: "코스닥 급등", points: ["사이드카 발동", " ", 3, "반발 매수"] } });
    const ai = createAiService(config, { fetchImpl });
    const url = "https://news.example.com/1";
    const s = await ai.summarizeArticle({ url, title: "코스닥 급등" });
    assert.equal(s.oneLine, "코스닥 급등");
    assert.deepEqual(s.points, ["사이드카 발동", "반발 매수"]);
    assert.match(calls.bodies[0].contents[0].parts[0].text, /사이드카를 발동했다/);
    assert.equal(calls.bodies[0].generationConfig.responseMimeType, "application/json");
    await ai.summarizeArticle({ url, title: "코스닥 급등" });
    assert.deepEqual([calls.page, calls.ai], [1, 1]);
  });

  it("본문이 짧으면 AI를 부르지 않고 null", async () => {
    const { calls, fetchImpl } = fakeFetch({ article: "<body><p>사진 기사입니다.</p></body>", reply: {} });
    const ai = createAiService(config, { fetchImpl });
    assert.equal(await ai.summarizeArticle({ url: "https://news.example.com/photo", title: "사진" }), null);
    assert.equal(calls.ai, 0);
  });

  it("브리핑: 근거 기사 번호를 기사로 바꾸고, 하루 상한을 넘으면 멈춘다", async () => {
    let now = Date.parse("2026-11-27T01:00:00Z");
    const reply = { headline: "증시 급등", points: [{ text: "코스닥 급등", refs: [1, 1, 3, 99] }], themes: [{ name: "국내 증시", line: "강세" }, { name: 1 }] };
    const { calls, fetchImpl } = fakeFetch({ reply });
    const ai = createAiService({ ...config, dailyLimit: 1 }, { fetchImpl, now: () => now });
    const items = [1, 2, 3].map((i) => ({ title: `기사${i}`, summary: "요약", url: `https://n.example.com/${i}` }));
    const b = await ai.briefing("all", async () => items);
    assert.equal(b.headline, "증시 급등");
    assert.deepEqual(b.points[0].refs, [{ title: "기사1", url: "https://n.example.com/1" }, { title: "기사3", url: "https://n.example.com/3" }]);
    assert.deepEqual(b.themes, [{ name: "국내 증시", line: "강세" }]);
    // 30분 안에는 같은 결과
    now += 10 * 60_000;
    assert.equal(await ai.briefing("all", async () => items), b);
    // 30분이 지나면 새로 만들어야 하지만 오늘 상한(1회)을 다 썼다
    now += 30 * 60_000;
    await assert.rejects(ai.briefing("all", async () => items), (e) => e.code === "limit");
    assert.equal(calls.ai, 1);
    // 기사가 너무 적으면 만들지 않는다
    assert.equal(await createAiService(config, { fetchImpl }).briefing("x", async () => items.slice(0, 2)), null);
  });

  it("경제 전망: 지표 숫자를 함께 보내고, 분야별 근거 기사를 붙인다", async () => {
    const reply = {
      headline: "증시 반등",
      summary: ["요약1", ""],
      areas: [{ name: "국내 증시", status: "상승", text: "강세", refs: [2] }, { name: "", text: "버림" }],
      outlook: { base: "변동성", upside: ["정책"], downside: ["금리"] },
      watch: [{ what: "FOMC", why: "금리 방향" }, { why: "이름 없음" }],
    };
    const { calls, fetchImpl } = fakeFetch({ reply });
    const ai = createAiService(config, { fetchImpl });
    const items = [1, 2, 3, 4, 5].map((i) => ({ title: `기사${i}`, url: `https://n.example.com/${i}` }));
    const o = await ai.outlook(async () => ({ items, indicators: [{ name: "한국 기준금리", value: 3.25, unit: "%", date: "2026-11-26", change: 0.25 }] }));
    assert.match(calls.bodies[0].contents[0].parts[0].text, /한국 기준금리: 3.25% \(2026-11-26 기준, 직전 대비 \+0.25\)/);
    assert.deepEqual(o.summary, ["요약1"]);
    assert.deepEqual(o.areas, [{ name: "국내 증시", status: "상승", text: "강세", refs: [{ title: "기사2", url: "https://n.example.com/2" }] }]);
    assert.deepEqual(o.watch, [{ what: "FOMC", why: "금리 방향" }]);
    assert.deepEqual(o.outlook, { base: "변동성", upside: ["정책"], downside: ["금리"] });
    // 기사가 적으면 만들지 않는다
    assert.equal(await createAiService(config, { fetchImpl }).outlook(async () => ({ items: items.slice(0, 4), indicators: [] })), null);
  });

  it("종목 요약: 분위기는 정해진 값만, 기사가 1건 이하면 AI를 부르지 않는다", async () => {
    const { calls, fetchImpl } = fakeFetch({ reply: { headline: "배당", points: [{ text: "30조 배당", refs: [1] }], tone: "아주 좋음", watch: ["실적"] } });
    const ai = createAiService(config, { fetchImpl });
    const s = await ai.stockNews({ id: "KR.005930", name: "삼성전자" }, async () => [{ title: "a", url: "https://x.example.com/a" }, { title: "b" }]);
    assert.equal(s.tone, "중립");
    assert.deepEqual(s.points[0].refs, [{ title: "a", url: "https://x.example.com/a" }]);
    assert.equal(await ai.stockNews({ id: "KR.000660", name: "SK하이닉스" }, async () => [{ title: "only" }]), null);
    assert.equal(calls.ai, 1);
  });
});
