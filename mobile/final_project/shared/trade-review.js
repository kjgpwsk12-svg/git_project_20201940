// 매매 복기: 내 매수·매도가 그때 차트에서 어떤 상황이었고, 그 뒤 주가가 어떻게 움직였는지 정리한다.
import { rsi, sma } from "./technical.js";

const AFTER = [5, 20]; // 거래 뒤 몇 거래일 수익률을 볼지
const daysBetween = (a, b) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000;

/**
 * @param {{ date: string, close: number, high: number, low: number }[]} candles 오래된 순 일봉
 * @param {{ date: string, type: "buy" | "sell", quantity: number, price: number, source?: string }[]} trades
 * @returns {{
 *   trades: {
 *     date: string, type: "buy" | "sell", quantity: number, price: number, source?: string,
 *     candleDate: string,                       // 거래를 맞춘 거래일 (거래일이 휴일이면 다음 거래일)
 *     rsi: number | null,                       // 그날 RSI
 *     vsMa20: number | null,                    // 그날 종가가 20일선보다 몇 % 위·아래였는지 (비율)
 *     runUp: number | null,                     // 거래 전 5거래일 수익률 (비율)
 *     rangePosition: number | null,             // 직전 60거래일 최저(0)~최고(1) 중 어디서 거래했는지
 *     after: Record<number, number | null>,     // 거래가 대비 n거래일 뒤 종가 수익률 (아직 안 지났으면 null)
 *     now: number,                              // 거래가 대비 지금 수익률
 *     tags: string[],                           // "추격 매수", "눌림 매수", "고점 매도" 같은 꼬리표
 *   }[],
 *   summary: null | { buys: number, sells: number, chaseRate: number | null, dipRate: number | null,
 *                     buyAfter20: number | null, sellAfter20: number | null, buyHit: number | null, sellHit: number | null,
 *                     notes: { tone: "good" | "warn" | "info", text: string }[] },
 * }}
 */
export function reviewTrades(candles, trades) {
  const closes = candles.map((c) => c.close);
  const r = rsi(closes);
  const ma20 = sma(closes, 20);
  const last = closes.at(-1);
  const reviewed = [];

  for (const t of [...trades].sort((a, b) => a.date.localeCompare(b.date))) {
    if (t.type !== "buy" && t.type !== "sell") continue;
    if (!(t.price > 0)) continue; // 가격이 없는 기록은 수익률을 계산할 수 없다
    const i = candles.findIndex((c) => c.date >= t.date);
    if (i < 0) continue;
    // 차트 시작보다 앞선 거래는 뺀다. 단, 연휴로 비는 며칠(5일 이내)은 다음 거래일로 맞춘다
    if (i === 0 && daysBetween(t.date, candles[0].date) > 5) continue;
    const window = candles.slice(Math.max(0, i - 59), i + 1);
    const lo = Math.min(...window.map((c) => c.low));
    const hi = Math.max(...window.map((c) => c.high));
    const runUp = i >= 6 ? closes[i - 1] / closes[i - 6] - 1 : null;
    const item = {
      ...t,
      candleDate: candles[i].date,
      rsi: r[i],
      vsMa20: ma20[i] === null ? null : closes[i] / ma20[i] - 1,
      runUp,
      rangePosition: hi > lo ? (t.price - lo) / (hi - lo) : null,
      after: Object.fromEntries(AFTER.map((n) => [n, i + n < closes.length ? closes[i + n] / t.price - 1 : null])),
      now: last / t.price - 1,
      tags: [],
    };
    const hot = (item.rsi !== null && item.rsi >= 65) || (runUp !== null && runUp >= 0.05);
    const cold = (item.rsi !== null && item.rsi <= 40) || (item.vsMa20 !== null && item.vsMa20 <= -0.03);
    if (t.type === "buy") {
      if (hot) item.tags.push("추격 매수");
      if (cold) item.tags.push("눌림 매수");
      if (item.rangePosition !== null && item.rangePosition >= 0.9) item.tags.push("고점권 매수");
    } else {
      if (hot) item.tags.push("강세 중 매도");
      if (cold) item.tags.push("약세 중 매도");
      if (item.rangePosition !== null && item.rangePosition <= 0.1) item.tags.push("저점권 매도");
    }
    reviewed.push(item);
  }

  return { trades: reviewed, summary: summarize(reviewed) };
}

const avg = (values) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);
const share = (items, fn) => (items.length ? items.filter(fn).length / items.length : null);
const pct = (v) => `${Math.round(v * 100)}%`;
const signed = (v) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;

function summarize(trades) {
  if (!trades.length) return null;
  const buys = trades.filter((t) => t.type === "buy");
  const sells = trades.filter((t) => t.type === "sell");
  const buys20 = buys.filter((t) => t.after[20] !== null);
  const sells20 = sells.filter((t) => t.after[20] !== null);
  const s = {
    buys: buys.length,
    sells: sells.length,
    chaseRate: share(buys, (t) => t.tags.includes("추격 매수")),
    dipRate: share(buys, (t) => t.tags.includes("눌림 매수")),
    buyAfter20: avg(buys20.map((t) => t.after[20])),
    sellAfter20: avg(sells20.map((t) => t.after[20])),
    buyHit: share(buys20, (t) => t.after[20] > 0),
    // 판 뒤 20일 동안 주가가 내렸으면 잘 판 것
    sellHit: share(sells20, (t) => t.after[20] < 0),
    notes: [],
  };
  const notes = s.notes;
  if (s.chaseRate !== null && buys.length >= 2 && s.chaseRate >= 0.5)
    notes.push({ tone: "warn", text: `매수의 ${pct(s.chaseRate)}가 이미 크게 오른 뒤(RSI 65 이상 또는 5일 +5% 이상)였어요. 추격 매수가 잦은 편이에요.` });
  if (s.dipRate !== null && buys.length >= 2 && s.dipRate >= 0.5)
    notes.push({ tone: "good", text: `매수의 ${pct(s.dipRate)}가 눌림(RSI 40 이하 또는 20일선 3% 아래)에서 이뤄졌어요.` });
  if (s.buyAfter20 !== null)
    notes.push({ tone: s.buyAfter20 >= 0 ? "good" : "warn", text: `산 뒤 20거래일 평균 ${signed(s.buyAfter20)} (오른 비율 ${pct(s.buyHit)}, ${buys20.length}건 기준).` });
  if (s.sellAfter20 !== null)
    notes.push(
      s.sellAfter20 > 0.03
        ? { tone: "warn", text: `판 뒤 20거래일 동안 평균 ${signed(s.sellAfter20)} 더 올랐어요. 너무 일찍 파는 경향이 있어요.` }
        : { tone: "good", text: `판 뒤 20거래일 평균 ${signed(s.sellAfter20)}. 판 시점이 나쁘지 않았어요 (내린 비율 ${pct(s.sellHit)}).` },
    );
  if (!notes.length) notes.push({ tone: "info", text: "거래가 아직 적어서 습관을 판단하기 어려워요. 거래가 쌓이면 더 정확해져요." });
  return s;
}
