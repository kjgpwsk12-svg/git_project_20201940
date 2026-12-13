// 확률 예측선: 과거 시세에서 추세·변동성·분포 모양을 추정해, 앞으로의 주가를 비율(분위수)별로 그린다.
//   1) 추세    최근 봉에 가중치를 더 준 로그 가격 회귀 기울기를 통계적 신뢰도만큼만 반영하고, 멀리 갈수록 약하게 한다
//   2) 변동성  최근 변동성(EWMA)에서 출발해 장기 평균 변동성으로 서서히 돌아간다고 본다 (GARCH식 기간 구조)
//   3) 분포    수익률의 왜도·첨도로 정규분포 분위수를 고친다 (Cornish-Fisher). 급락·급등이 잦은 종목은 꼬리가 두꺼워진다
//   4) 검증    과거 시점마다 그때까지의 데이터로만 예측해 실제 주가와 비교한다 (워크포워드 백테스트)
// 과거 흐름에서 나온 통계적 참고선일 뿐 실제 주가를 맞히는 모델이 아니다.

/** 계산하는 분위수(%) — 5는 "100번 중 5번은 이보다 낮다"는 뜻 */
export const QUANTILES = [5, 10, 25, 50, 75, 90, 95];

/** 범위(%) → [아래 분위수, 위 분위수] */
export const BANDS = { 50: [25, 75], 80: [10, 90], 90: [5, 95] };

const DEFAULTS = {
  lookback: 120, // 추정에 쓰는 최근 봉 수
  horizon: 20, // 예측할 거래일 수
  trendHalfLife: 30, // 추세 회귀 가중치가 절반이 되는 봉 수
  trendDecay: 0.98, // 하루마다 남는 추세 비율 (추세는 오래 이어지지 않는다)
  ewmaLambda: 0.94, // 최근 변동성 가중치 (RiskMetrics 표준값)
  volReversion: 0.97, // 하루마다 남는 "최근-장기 변동성 차이" 비율
};
const MIN_BARS = 30;

/** date(YYYY-MM-DD) 다음 평일 count개. 공휴일은 고려하지 않는다 */
export function nextWeekdays(date, count) {
  const out = [];
  const d = new Date(`${date}T00:00:00Z`);
  while (out.length < count) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/** 표준정규분포 역누적분포 (Acklam 근사, 오차 1e-9 수준) */
export function normalQuantile(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Cornish-Fisher: 왜도 s, 초과첨도 k로 정규분포 분위수 z를 고친다 */
function cornishFisher(z, s, k) {
  return z + ((z * z - 1) * s) / 6 + ((z ** 3 - 3 * z) * k) / 24 - ((2 * z ** 3 - 5 * z) * s * s) / 36;
}

const mean = (xs) => xs.reduce((sum, x) => sum + x, 0) / xs.length;

/** 과거 시세에서 예측에 쓰는 값들을 추정한다 */
function estimate(candles, o) {
  const closes = candles.slice(-o.lookback).map((c) => c.close).filter((v) => v > 0);
  const n = closes.length;
  if (n < MIN_BARS) return null;
  const logs = closes.map(Math.log);
  const returns = logs.slice(1).map((y, i) => y - logs[i]);
  const rMean = mean(returns);
  const variance = returns.reduce((sum, r) => sum + (r - rMean) ** 2, 0) / (returns.length - 1);
  const sigmaLong = Math.sqrt(variance);

  // 1) 추세: 최근일수록 무거운 가중 최소제곱 기울기
  const w = logs.map((_, i) => 0.5 ** ((n - 1 - i) / o.trendHalfLife));
  const wSum = w.reduce((s, v) => s + v, 0);
  const xMean = w.reduce((s, v, i) => s + v * i, 0) / wSum;
  const yMean = w.reduce((s, v, i) => s + v * logs[i], 0) / wSum;
  let sxx = 0;
  let sxy = 0;
  logs.forEach((y, i) => {
    sxx += w[i] * (i - xMean) ** 2;
    sxy += w[i] * (i - xMean) * (y - yMean);
  });
  const slope = sxx > 0 ? sxy / sxx : 0;
  // 기울기가 하루 변동성에 비해 얼마나 뚜렷한지(t값)로 반영 비율을 정한다: t=1 → 50%, t=2 → 80%
  const nEff = wSum ** 2 / w.reduce((s, v) => s + v * v, 0);
  const t = sigmaLong > 0 ? (slope * Math.sqrt(nEff)) / sigmaLong : 0;
  const trustTrend = sigmaLong > 0 ? (t * t) / (t * t + 1) : 1;
  const drift = slope * trustTrend;

  // 2) 최근 변동성: 지수가중 이동평균 (처음 20개로 시작값을 잡는다)
  let ewmaVar = mean(returns.slice(0, 20).map((r) => r * r));
  for (const r of returns) ewmaVar = o.ewmaLambda * ewmaVar + (1 - o.ewmaLambda) * r * r;

  // 3) 분포 모양: 표본 왜도·초과첨도. 표본이 적으면 튀므로 범위를 묶는다
  let skew = 0;
  let kurt = 0;
  if (sigmaLong > 0) {
    const m3 = mean(returns.map((r) => (r - rMean) ** 3));
    const m4 = mean(returns.map((r) => (r - rMean) ** 4));
    skew = Math.max(-1, Math.min(1, m3 / sigmaLong ** 3));
    kurt = Math.max(0, Math.min(6, m4 / sigmaLong ** 4 - 3));
  }

  return { last: closes[n - 1], n, slope, trustTrend, drift, sigmaNow: Math.sqrt(ewmaVar), sigmaLong, skew, kurt };
}

/** h일 뒤 로그 가격 분포의 분위수 함수 (p: 0~1) */
function horizonQuantile(e, o, h) {
  let driftSum = 0;
  let varSum = 0;
  const gap = e.sigmaNow ** 2 - e.sigmaLong ** 2;
  for (let k = 1; k <= h; k++) {
    driftSum += e.drift * o.trendDecay ** k;
    varSum += e.sigmaLong ** 2 + gap * o.volReversion ** k;
  }
  const center = Math.log(e.last) + driftSum;
  const sd = Math.sqrt(Math.max(0, varSum));
  // 여러 날을 더하면 정규분포에 가까워진다: 왜도는 √h, 초과첨도는 h로 나눈다
  const s = e.skew / Math.sqrt(h);
  const k = e.kurt / h;
  return (p) => center + sd * cornishFisher(normalQuantile(p), s, k);
}

/**
 * @param {{ date: string, close: number }[]} candles 오래된 순 일봉
 * @param {Partial<typeof DEFAULTS>} options
 * @returns {null | {
 *   dates: string[],                        // [0]은 마지막 봉 날짜
 *   quantiles: Record<number, number[]>,    // 분위수별 가격, [0]은 현재가
 *   horizon: number, lookback: number,
 *   dailyDrift: number, trendTrust: number, // 반영한 하루 추세(비율)와 반영 비율(0~1)
 *   volatilityNow: number, volatilityLong: number, // 하루 변동성 (로그 수익률 표준편차)
 *   skew: number, kurtosis: number,
 *   upProbability: number,                  // horizon 뒤 현재가보다 높을 확률
 *   probabilityBelow: (price: number) => number, // horizon 뒤 price보다 낮을 확률
 * }} 봉이 30개보다 적으면 null
 */
export function probabilisticForecast(candles, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const e = estimate(candles, o);
  if (!e) return null;
  const lastDate = candles.at(-1).date;
  const dates = [lastDate, ...nextWeekdays(lastDate, o.horizon)];
  const quantiles = Object.fromEntries(QUANTILES.map((q) => [q, [e.last]]));
  for (let h = 1; h <= o.horizon; h++) {
    const at = horizonQuantile(e, o, h);
    for (const q of QUANTILES) quantiles[q].push(Math.exp(at(q / 100)));
  }

  // 기간 끝 주가가 price보다 낮을 확률: 분위수 함수가 price를 지나는 p를 이분법으로 찾는다
  const end = horizonQuantile(e, o, o.horizon);
  const probabilityBelow = (price) => {
    const target = Math.log(price);
    let lo = 0.0005;
    let hi = 0.9995;
    if (end(lo) >= target) return 0;
    if (end(hi) <= target) return 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (end(mid) < target) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };

  return {
    dates,
    quantiles,
    horizon: o.horizon,
    lookback: e.n,
    dailyDrift: Math.expm1(e.drift),
    trendTrust: e.trustTrend,
    volatilityNow: e.sigmaNow,
    volatilityLong: e.sigmaLong,
    skew: e.skew,
    kurtosis: e.kurt,
    upProbability: 1 - probabilityBelow(e.last),
    probabilityBelow,
  };
}

/**
 * 워크포워드 백테스트: 과거 각 시점에서 그때까지의 봉만으로 horizon 뒤를 예측하고 실제와 비교한다.
 * @returns {null | {
 *   samples: number,
 *   coverage: Record<number, number>, // 범위(%)별로 실제 주가가 범위 안에 들어온 비율
 *   directionHit: number,             // 중앙선 방향(오름/내림)이 맞은 비율
 *   error: number,                    // 중앙선과 실제 주가의 평균 오차(비율)
 *   naiveError: number,               // "현재가 그대로"라고 했을 때의 평균 오차 (비교 기준)
 * }} 시험 횟수가 10번보다 적으면 null
 */
export function backtestForecast(candles, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const minHistory = options.minHistory ?? 60;
  const hits = Object.fromEntries(Object.keys(BANDS).map((level) => [level, 0]));
  let samples = 0;
  let direction = 0;
  let directionCount = 0;
  let error = 0;
  let naiveError = 0;

  for (let t = minHistory; t + o.horizon < candles.length; t++) {
    const e = estimate(candles.slice(0, t + 1), o);
    if (!e) continue;
    const at = horizonQuantile(e, o, o.horizon);
    const actual = candles[t + o.horizon].close;
    const logActual = Math.log(actual);
    for (const [level, [low, high]] of Object.entries(BANDS)) {
      if (at(low / 100) <= logActual && logActual <= at(high / 100)) hits[level]++;
    }
    const median = Math.exp(at(0.5));
    const predicted = Math.sign(median - e.last);
    const real = Math.sign(actual - e.last);
    if (predicted !== 0 && real !== 0) {
      directionCount++;
      if (predicted === real) direction++;
    }
    error += Math.abs(actual / median - 1);
    naiveError += Math.abs(actual / e.last - 1);
    samples++;
  }
  if (samples < 10) return null;

  return {
    samples,
    coverage: Object.fromEntries(Object.entries(hits).map(([level, count]) => [level, count / samples])),
    directionHit: directionCount ? direction / directionCount : null,
    error: error / samples,
    naiveError: naiveError / samples,
  };
}
