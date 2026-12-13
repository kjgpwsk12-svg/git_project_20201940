// 추세선과 차트 형성(패턴): 최근 봉의 고점·저점(피벗)을 이어 저항선·지지선을 긋고, 두 선의 기울기와 폭 변화로
// 채널·박스권·삼각형·쐐기 같은 형성을 판별한다. 선을 미래 날짜까지 늘려 예측선과 한 화면에서 비교할 수 있게 한다.
import { nextWeekdays } from "./forecast.js";

const DEFAULTS = {
  period: "auto", // "auto" 또는 볼 거래일 수(40·80·160 등)
  lookback: 80, // 자동일 때 처음 보는 최근 봉 수
  pivotWindow: null, // 앞뒤 이 개수의 봉보다 높으면(낮으면) 고점(저점). null이면 기간에 맞춰 정한다
  future: 20, // 미래로 늘려 그릴 거래일 수
  flat: 0.03, // 구간 전체에서 이 비율보다 덜 움직이면 "수평"
};

/** 기간 선택 버튼 값 */
export const TREND_PERIODS = [
  { value: "auto", label: "자동" },
  { value: 40, label: "단기 40일" },
  { value: 80, label: "중기 80일" },
  { value: 160, label: "장기 160일" },
];

/** 기간이 길수록 넓은 창으로 고점·저점을 골라 큰 고점·저점만 남긴다 */
export function pivotWindowFor(length) {
  return length <= 50 ? 3 : length <= 100 ? 5 : 8;
}

/** 형성별 이름·해석. bias: 과거 경험상 이후 흐름이 기우는 방향 */
export const PATTERNS = {
  "up-channel": { name: "상승 채널", bias: "up", text: "고점과 저점이 함께 높아지고 있어요. 지지선 근처에서 반등하는 흐름이 이어지는지가 관건이에요." },
  "down-channel": { name: "하락 채널", bias: "down", text: "고점과 저점이 함께 낮아지고 있어요. 저항선을 넘어서기 전까지는 하락 흐름으로 봐요." },
  range: { name: "박스권 (횡보)", bias: "neutral", text: "일정한 가격대 안에서 오르내리고 있어요. 위·아래 어느 쪽으로 벗어나는지가 다음 방향을 정해요." },
  "ascending-triangle": { name: "상승 삼각형", bias: "up", text: "고점은 비슷한데 저점이 높아지며 좁혀지고 있어요. 저항선 위로 돌파하는 경우가 많은 형성이에요." },
  "descending-triangle": { name: "하락 삼각형", bias: "down", text: "저점은 비슷한데 고점이 낮아지며 좁혀지고 있어요. 지지선 아래로 이탈하는 경우가 많은 형성이에요." },
  "symmetric-triangle": { name: "대칭 삼각형 (수렴)", bias: "neutral", text: "고점은 낮아지고 저점은 높아지며 폭이 줄고 있어요. 꼭짓점에 가까워질수록 큰 움직임이 나오기 쉬워요." },
  "rising-wedge": { name: "상승 쐐기", bias: "down", text: "오르고는 있지만 폭이 좁아지며 힘이 약해지고 있어요. 지지선 이탈 시 하락 전환 신호로 봐요." },
  "falling-wedge": { name: "하락 쐐기", bias: "up", text: "내리고는 있지만 폭이 좁아지며 하락 힘이 약해지고 있어요. 저항선 돌파 시 상승 전환 신호로 봐요." },
  broadening: { name: "확산형", bias: "neutral", text: "고점은 높아지고 저점은 낮아지며 흔들림이 커지고 있어요. 방향보다 변동성이 커지는 구간이에요." },
};

/** 앞뒤 window개 봉보다 높은 고점, 낮은 저점의 위치 */
export function findPivots(candles, window = DEFAULTS.pivotWindow) {
  const highs = [];
  const lows = [];
  for (let i = window; i < candles.length - window; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - window; j <= i + window && (isHigh || isLow); j++) {
      if (j === i) continue;
      if (candles[j].high >= candles[i].high) isHigh = false;
      if (candles[j].low <= candles[i].low) isLow = false;
    }
    if (isHigh) highs.push(i);
    if (isLow) lows.push(i);
  }
  return { highs, lows };
}

/** 최소제곱 직선 y = slope·x + intercept 와 설명력 R² */
function fitLine(xs, ys) {
  const n = xs.length;
  const xMean = xs.reduce((s, x) => s + x, 0) / n;
  const yMean = ys.reduce((s, y) => s + y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  xs.forEach((x, i) => {
    sxx += (x - xMean) ** 2;
    sxy += (x - xMean) * (ys[i] - yMean);
    syy += (ys[i] - yMean) ** 2;
  });
  const slope = sxx > 0 ? sxy / sxx : 0;
  return { slope, intercept: yMean - slope * xMean, r2: syy > 0 ? (sxy * sxy) / (sxx * syy) : 1 };
}

const at = (line, x) => line.slope * x + line.intercept;

/**
 * 기울기는 고점(저점)들의 최소제곱 직선을 따르고, 위치는 고점들이 넘지 않도록(저점들이 깨지 않도록) 평행 이동한다.
 * 손으로 긋는 추세선처럼 가장 바깥 고점·저점에 닿는 선이 된다.
 */
function envelopeLine(points, side) {
  const line = fitLine(points.map((p) => p.x), points.map((p) => p.y));
  const residuals = points.map((p) => p.y - at(line, p.x));
  const shift = side === "upper" ? Math.max(...residuals) : Math.min(...residuals);
  return { ...line, intercept: line.intercept + shift };
}

/** 두 선의 기울기와 폭 변화로 형성을 판별한다. start: 두 선이 모두 시작된 위치 */
function classify(upper, lower, center, start, len, avg, flat) {
  const span = len - start;
  const move = (line, n) => (line.slope * n) / avg; // 구간에서 움직인 비율
  const dir = (line, n) => (Math.abs(move(line, n)) < flat ? 0 : Math.sign(line.slope));
  const u = dir(upper, span);
  const l = dir(lower, span);
  const widthStart = at(upper, start) - at(lower, start);
  const widthEnd = at(upper, len - 1) - at(lower, len - 1);
  const ratio = widthStart > 0 ? widthEnd / widthStart : 1;

  if (ratio < 0.7) {
    if (u === 0 && l > 0) return "ascending-triangle";
    if (u < 0 && l === 0) return "descending-triangle";
    if (u > 0 && l > 0) return "rising-wedge";
    if (u < 0 && l < 0) return "falling-wedge";
    return "symmetric-triangle";
  }
  if (ratio > 1.4 && u >= 0 && l <= 0) return "broadening";
  if (u === 0 && l === 0) return "range";
  const c = dir(center, len);
  if (c > 0) return "up-channel";
  if (c < 0) return "down-channel";
  return "range";
}

/**
 * @param {{ date: string, high: number, low: number, close: number }[]} candles 오래된 순 일봉
 * @param {Partial<typeof DEFAULTS>} options
 * @returns {null | {
 *   pattern: keyof typeof PATTERNS,
 *   period: "auto" | number, lookback: number,      // 고른 기간과 실제로 본 봉 수
 *   adjusted: boolean,                              // 자동에서 선이 엇갈려 기간을 줄였는지
 *   pivotWindow: number,
 *   dates: string[], split: number,                 // dates[split]이 마지막 봉, 그 뒤는 미래
 *   resistance: (number|null)[], support: (number|null)[], center: number[], // 선이 시작되기 전은 null
 *   starts: { resistance: number, support: number }, // 저항선·지지선이 시작되는 위치(첫 고점·저점)
 *   pivots: { highs: Pivot[], lows: Pivot[] },       // 선을 긋는 데 쓴 고점·저점 (Pivot = { date, price, touch })
 *   strength: number,                               // 중심 추세선의 R² (0~1, 클수록 추세가 뚜렷)
 *   dailySlope: number,                             // 중심 추세선의 하루 기울기 (현재가 대비 비율)
 *   position: number,                               // 마지막 종가가 지지선(0)~저항선(1) 사이 어디인지
 *   breakout: "above" | "below" | null,             // 마지막 종가가 선을 벗어났는지
 *   apexIn: number | null,                          // 두 선이 만나는 꼭짓점까지 남은 거래일 (수렴형만)
 *   touches: { resistance: number, support: number },
 * }} 고점·저점이 두 개씩 안 되거나 두 선이 엇갈리면 null
 */
export function analyzeTrend(candles, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const period = Number(o.period);
  if (o.period !== "auto" && Number.isFinite(period) && period >= 30) {
    const lookback = Math.min(period, candles.length);
    return analyzeWindow(candles.slice(-lookback), o, { period, adjusted: false });
  }
  // 구간 안에서 저항선과 지지선이 엇갈리면 형성이 이미 끝난 것이므로 더 최근 구간으로 다시 찾는다
  // (시세가 처음 기간보다 짧으면 있는 만큼부터 시작하고, 같은 길이를 두 번 보지 않는다)
  const first = Math.min(o.lookback, candles.length);
  for (let lookback = first; lookback >= 30; lookback = lookback - 15 >= 30 || lookback === 30 ? lookback - 15 : 30) {
    const result = analyzeWindow(candles.slice(-lookback), o, { period: "auto", adjusted: lookback < first });
    if (result) return result;
  }
  return null;
}

function analyzeWindow(recent, o, meta) {
  const len = recent.length;
  if (len < 30) return null;

  // 고점·저점이 부족하면 더 좁은 창으로 다시 찾는다
  let pivotWindow = o.pivotWindow ?? pivotWindowFor(len);
  let pivots = findPivots(recent, pivotWindow);
  while ((pivots.highs.length < 2 || pivots.lows.length < 2) && pivotWindow > 2) {
    pivotWindow = Math.max(2, Math.floor(pivotWindow / 2));
    pivots = findPivots(recent, pivotWindow);
  }
  if (pivots.highs.length < 2 || pivots.lows.length < 2) return null;

  const upper = envelopeLine(pivots.highs.map((i) => ({ x: i, y: recent[i].high })), "upper");
  const lower = envelopeLine(pivots.lows.map((i) => ({ x: i, y: recent[i].low })), "lower");
  const starts = { resistance: pivots.highs[0], support: pivots.lows[0] };
  const start = Math.max(starts.resistance, starts.support);
  if (at(upper, start) <= at(lower, start) || at(upper, len - 1) <= at(lower, len - 1)) return null;
  const center = fitLine(recent.map((_, i) => i), recent.map((c) => c.close));
  const avg = recent.reduce((s, c) => s + c.close, 0) / len;
  const pattern = classify(upper, lower, center, start, len, avg, o.flat);

  const lastDate = recent.at(-1).date;
  const dates = [...recent.map((c) => c.date), ...nextWeekdays(lastDate, o.future)];
  const line = (l, from = 0) => dates.map((_, i) => (i < from ? null : at(l, i)));
  const last = len - 1;
  const close = recent[last].close;
  const res = at(upper, last);
  const sup = at(lower, last);

  let apexIn = null;
  if (upper.slope < lower.slope) {
    const x = (lower.intercept - upper.intercept) / (upper.slope - lower.slope);
    // 너무 먼 꼭짓점은 사실상 평행이라 의미가 없다
    if (x > last && x - last <= len) apexIn = Math.round(x - last);
  }
  // 선에서 하루 변동폭 정도(평균 고저폭) 안이면 "닿았다"고 센다
  const tolerance = recent.reduce((s, c) => s + (c.high - c.low), 0) / len;
  const pivotInfo = (indexes, l, key) =>
    indexes.map((i) => ({ date: recent[i].date, price: recent[i][key], touch: Math.abs(recent[i][key] - at(l, i)) <= tolerance }));
  const highs = pivotInfo(pivots.highs, upper, "high");
  const lows = pivotInfo(pivots.lows, lower, "low");

  return {
    pattern,
    period: meta.period,
    lookback: len,
    adjusted: meta.adjusted,
    pivotWindow,
    dates,
    split: last,
    resistance: line(upper, starts.resistance),
    support: line(lower, starts.support),
    center: line(center),
    starts,
    pivots: { highs, lows },
    strength: center.r2,
    dailySlope: center.slope / close,
    position: res > sup ? (close - sup) / (res - sup) : 0.5,
    breakout: close > res ? "above" : close < sup ? "below" : null,
    apexIn,
    touches: { resistance: highs.filter((p) => p.touch).length, support: lows.filter((p) => p.touch).length },
  };
}

/**
 * 추세선과 예측선을 이어서 본다: 예측 기간 끝에 저항선 위·지지선 아래·사이에 있을 확률과 중앙 예측선의 위치.
 * @param {ReturnType<typeof analyzeTrend>} trend future가 forecast.horizon 이상이어야 한다
 * @param {{ horizon: number, quantiles: Record<number, number[]>, probabilityBelow: (price: number) => number }} forecast
 */
export function linkTrendForecast(trend, forecast) {
  // 추세선이 예측 기간보다 짧게 그려졌으면 있는 끝까지만 본다
  const index = Math.min(trend.split + forecast.horizon, trend.dates.length - 1);
  // 꼭짓점을 지나면 두 선이 엇갈리므로 높은 쪽을 위, 낮은 쪽을 아래로 본다
  const resistance = Math.max(trend.resistance[index], trend.support[index]);
  const support = Math.min(trend.resistance[index], trend.support[index]);
  const median = forecast.quantiles[50].at(-1);
  const above = 1 - forecast.probabilityBelow(resistance);
  const below = support > 0 ? forecast.probabilityBelow(support) : 0;
  return {
    resistance,
    support,
    above,
    below,
    inside: Math.max(0, 1 - above - below),
    medianPosition: resistance > support ? (median - support) / (resistance - support) : 0.5,
    pastApex: trend.resistance[index] < trend.support[index],
  };
}
