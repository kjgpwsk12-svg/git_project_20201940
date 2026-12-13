// 종목 한 개의 "지금 상태" 요약 수치. 알림 조건 확인과 종목 스크리너가 함께 쓴다.
// 서버가 여러 종목을 한꺼번에 계산해 보내고, 브라우저는 이 값으로 조건을 비교만 한다.
import { probabilisticForecast } from "./forecast.js";
import { buildSignals, tallySignals } from "./signals.js";
import { annualVolatility, crossovers, rsi, sma } from "./technical.js";
import { PATTERNS, analyzeTrend } from "./trendlines.js";

/**
 * @param {{ date: string, open: number, high: number, low: number, close: number, volume: number }[]} candles 오래된 순 일봉
 * @returns {null | {
 *   date: string, price: number, changePercent: number | null,
 *   rsi: number | null,
 *   ma: { 5: number|null, 20: number|null, 60: number|null }, aboveMa20: boolean | null,
 *   cross: { type: "golden" | "dead", daysAgo: number } | null,   // 5·20일선 최근 크로스 (10거래일 안)
 *   volumeRatio: number | null,                                   // 오늘 거래량 / 직전 20일 평균
 *   high: number, low: number, fromHigh: number, fromLow: number, // 기간 최고·최저가와 현재가의 거리 (비율)
 *   volatility: number | null,                                    // 연 변동성
 *   trend: null | { pattern: string, name: string, bias: string, position: number, breakout: string | null, dailySlope: number,
 *                   resistance: number, support: number },
 *   upProbability: number | null,                                 // 20거래일 뒤 현재가보다 높을 확률
 *   tally: { up: number, down: number, warn: number, neutral: number },
 * }}
 */
export function buildSnapshot(candles) {
  if (!candles?.length) return null;
  const closes = candles.map((c) => c.close);
  const last = candles.length - 1;
  const close = closes[last];
  const prev = closes[last - 1];

  const ma = { 5: sma(closes, 5), 20: sma(closes, 20), 60: sma(closes, 60) };
  const recentCross = crossovers(ma[5], ma[20]).filter((c) => last - c.index < 10).at(-1);
  const avgVolume = last >= 20 ? candles.slice(last - 20, last).reduce((s, c) => s + c.volume, 0) / 20 : null;
  const high = Math.max(...candles.map((c) => c.high));
  const low = Math.min(...candles.map((c) => c.low));

  const trend = candles.length >= 30 ? analyzeTrend(candles) : null;
  const forecast = candles.length >= 30 ? probabilisticForecast(candles, { horizon: 20 }) : null;
  const signals = buildSignals(candles, { trend, patternInfo: trend ? PATTERNS[trend.pattern] : null, forecast });

  return {
    date: candles[last].date,
    price: close,
    changePercent: prev ? ((close - prev) / prev) * 100 : null,
    rsi: rsi(closes)[last],
    ma: { 5: ma[5][last], 20: ma[20][last], 60: ma[60][last] },
    aboveMa20: ma[20][last] === null ? null : close > ma[20][last],
    cross: recentCross ? { type: recentCross.type, daysAgo: last - recentCross.index } : null,
    volumeRatio: avgVolume ? candles[last].volume / avgVolume : null,
    high,
    low,
    fromHigh: close / high - 1,
    fromLow: close / low - 1,
    volatility: annualVolatility(closes),
    trend: trend && {
      pattern: trend.pattern,
      name: PATTERNS[trend.pattern].name,
      bias: PATTERNS[trend.pattern].bias,
      position: trend.position,
      breakout: trend.breakout,
      dailySlope: trend.dailySlope,
      resistance: trend.resistance[trend.split],
      support: trend.support[trend.split],
    },
    upProbability: forecast?.upProbability ?? null,
    tally: tallySignals(signals),
  };
}
