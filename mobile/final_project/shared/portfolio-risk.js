// 포트폴리오 분석: 보유 비중과 종목별 일봉으로 분산 정도, 전체 변동성, 종목끼리 같이 움직이는 정도를 계산한다.
import { correlation, maxDrawdown, pairedReturns } from "./technical.js";

/** 모든 종목에 공통으로 있는 날짜(오래된 순) */
function commonDates(seriesList) {
  const sets = seriesList.map((s) => new Set(s.map((c) => c.date)));
  return [...sets[0]].filter((d) => sets.every((set) => set.has(d))).sort();
}

/**
 * @param {{ id: string, name: string, weight: number }[]} holdings weight는 0~1, 합이 1
 * @param {Record<string, { date: string, close: number }[]>} candlesById
 * @returns {null | {
 *   effectiveCount: number,        // 비중을 고려한 "실질 종목 수" (1/Σw²)
 *   maxWeight: { name: string, weight: number },
 *   volatility: number | null,     // 포트폴리오 연 변동성 (종목 간 상관 반영)
 *   standaloneVolatility: number | null, // 종목 변동성을 비중대로 단순 합한 값 (상관 1일 때)
 *   diversification: number | null,      // 분산 효과: 1 − 변동성/단순합 (클수록 서로 상쇄)
 *   maxDrawdown: number | null,    // 지금 비중으로 기간 내내 들고 있었다면의 최대 낙폭
 *   correlations: { a: string, b: string, value: number }[], // 종목 쌍별 상관, 높은 순
 *   days: number,
 *   notes: { tone: "warn" | "good" | "info", text: string }[],
 * }}
 */
export function analyzePortfolio(holdings, candlesById) {
  const items = holdings.filter((h) => h.weight > 0 && candlesById[h.id]?.length > 1);
  if (!items.length) return null;
  const weightSum = items.reduce((s, h) => s + h.weight, 0);
  const w = items.map((h) => h.weight / weightSum);
  const effectiveCount = 1 / w.reduce((s, v) => s + v * v, 0);
  const top = items.reduce((a, b) => (b.weight > a.weight ? b : a));

  // 공통 날짜의 하루 수익률 행렬
  const dates = commonDates(items.map((h) => candlesById[h.id]));
  const closeOn = items.map((h) => new Map(candlesById[h.id].map((c) => [c.date, c.close])));
  const returns = items.map((_, i) => dates.slice(1).map((d, t) => Math.log(closeOn[i].get(d) / closeOn[i].get(dates[t]))));
  const days = dates.length;

  let volatility = null;
  let standaloneVolatility = null;
  let mdd = null;
  if (days >= 20) {
    const n = returns[0].length;
    const means = returns.map((r) => r.reduce((s, v) => s + v, 0) / n);
    const cov = (i, j) => returns[i].reduce((s, v, t) => s + (v - means[i]) * (returns[j][t] - means[j]), 0) / (n - 1);
    let variance = 0;
    for (let i = 0; i < items.length; i++) for (let j = 0; j < items.length; j++) variance += w[i] * w[j] * cov(i, j);
    volatility = Math.sqrt(Math.max(0, variance) * 252);
    standaloneVolatility = items.reduce((s, _, i) => s + w[i] * Math.sqrt(cov(i, i) * 252), 0);
    // 첫날 비중대로 사서 그대로 들고 있었다고 보고 가치 흐름을 만든다
    const value = dates.map((d) => items.reduce((s, _, i) => s + (w[i] * closeOn[i].get(d)) / closeOn[i].get(dates[0]), 0));
    mdd = maxDrawdown(value).maxDrawdown;
  }

  const correlations = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const value = correlation(pairedReturns(candlesById[items[i].id], candlesById[items[j].id]));
      if (value !== null) correlations.push({ a: items[i].name, b: items[j].name, value });
    }
  }
  correlations.sort((x, y) => y.value - x.value);

  const diversification = volatility !== null && standaloneVolatility > 0 ? 1 - volatility / standaloneVolatility : null;
  const notes = [];
  if (items.length === 1) notes.push({ tone: "warn", text: "한 종목에 모두 투자하고 있어요. 그 종목의 등락이 그대로 전체 손익이 돼요." });
  else if (top.weight / weightSum >= 0.4) notes.push({ tone: "warn", text: `${top.name} 비중이 ${Math.round((top.weight / weightSum) * 100)}%예요. 한 종목이 40%를 넘으면 그 종목에 크게 좌우돼요.` });
  const tight = correlations.filter((c) => c.value >= 0.7);
  if (tight.length) notes.push({ tone: "warn", text: `${tight[0].a}·${tight[0].b}는 상관 ${tight[0].value.toFixed(2)}로 거의 같이 움직여요. 분산 효과가 작아요.` });
  const hedge = correlations.filter((c) => c.value <= 0.2);
  if (hedge.length) notes.push({ tone: "good", text: `${hedge.at(-1).a}·${hedge.at(-1).b}는 따로 움직이는 편(상관 ${hedge.at(-1).value.toFixed(2)})이라 서로 위험을 덜어 줘요.` });
  if (diversification !== null) notes.push({ tone: diversification >= 0.15 ? "good" : "info", text: `종목끼리 등락이 상쇄되어 전체 변동성이 단순 합보다 ${Math.round(diversification * 100)}% 낮아요.` });

  return {
    effectiveCount,
    maxWeight: { name: top.name, weight: top.weight / weightSum },
    volatility,
    standaloneVolatility,
    diversification,
    maxDrawdown: mdd,
    correlations,
    days,
    notes,
  };
}
