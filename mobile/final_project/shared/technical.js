// 기술적 지표와 위험 지표. 모든 배열 결과는 입력과 길이가 같고, 계산할 수 없는 앞부분은 null이다.

/** 단순 이동평균 */
export function sma(values, n) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  values.forEach((v, i) => {
    sum += v;
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  });
  return out;
}

/** 지수 이동평균: 처음 n개의 단순 평균에서 시작한다 */
export function ema(values, n) {
  const out = new Array(values.length).fill(null);
  const k = 2 / (n + 1);
  let prev = null;
  let start = values.findIndex((v) => v !== null);
  if (start < 0 || values.length - start < n) return out;
  for (let i = start; i < values.length; i++) {
    if (i < start + n - 1) continue;
    prev = i === start + n - 1 ? values.slice(start, start + n).reduce((s, v) => s + v, 0) / n : values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** RSI (Wilder 평활). 70 이상 과매수, 30 이하 과매도로 본다 */
export function rsi(closes, n = 14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length <= n) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= n;
  loss /= n;
  const value = () => (loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss));
  out[n] = value();
  for (let i = n + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
    out[i] = value();
  }
  return out;
}

/** MACD: 12일 EMA − 26일 EMA, 시그널은 그 9일 EMA, 히스토그램은 둘의 차 */
export function macd(closes, fast = 12, slow = 26, signalN = 9) {
  const f = ema(closes, fast);
  const s = ema(closes, slow);
  const line = closes.map((_, i) => (f[i] === null || s[i] === null ? null : f[i] - s[i]));
  const signal = ema(line, signalN);
  const histogram = line.map((v, i) => (v === null || signal[i] === null ? null : v - signal[i]));
  return { macd: line, signal, histogram };
}

/** 볼린저 밴드: n일 평균 ± k·표준편차 */
export function bollinger(closes, n = 20, k = 2) {
  const middle = sma(closes, n);
  const upper = new Array(closes.length).fill(null);
  const lower = new Array(closes.length).fill(null);
  for (let i = n - 1; i < closes.length; i++) {
    const window = closes.slice(i - n + 1, i + 1);
    const sd = Math.sqrt(window.reduce((s, v) => s + (v - middle[i]) ** 2, 0) / n);
    upper[i] = middle[i] + k * sd;
    lower[i] = middle[i] - k * sd;
  }
  return { middle, upper, lower };
}

/** 빠른 선이 느린 선을 위로 뚫으면 골든크로스, 아래로 뚫으면 데드크로스 */
export function crossovers(fast, slow) {
  const out = [];
  for (let i = 1; i < fast.length; i++) {
    if ([fast[i], slow[i], fast[i - 1], slow[i - 1]].includes(null)) continue;
    const before = fast[i - 1] - slow[i - 1];
    const now = fast[i] - slow[i];
    if (before <= 0 && now > 0) out.push({ index: i, type: "golden" });
    else if (before >= 0 && now < 0) out.push({ index: i, type: "dead" });
  }
  return out;
}

/** 거래량이 직전 n일 평균의 ratio배 이상인 날 */
export function volumeSpikes(candles, n = 20, ratio = 2) {
  const out = [];
  for (let i = n; i < candles.length; i++) {
    const avg = candles.slice(i - n, i).reduce((s, c) => s + c.volume, 0) / n;
    if (avg > 0 && candles[i].volume >= avg * ratio) out.push({ index: i, ratio: candles[i].volume / avg });
  }
  return out;
}

/**
 * 가격대별 거래량(매물대): 기간 최저~최고가를 bins칸으로 나누고 각 봉의 거래량을 그 봉이 지나간 칸에 고르게 나눈다.
 * @returns {{ low: number, high: number, volume: number, share: number }[]} 낮은 가격대부터
 */
export function volumeProfile(candles, bins = 20) {
  const low = Math.min(...candles.map((c) => c.low));
  const high = Math.max(...candles.map((c) => c.high));
  const step = (high - low) / bins || 1;
  const volumes = new Array(bins).fill(0);
  for (const c of candles) {
    const from = Math.min(bins - 1, Math.floor((c.low - low) / step));
    const to = Math.min(bins - 1, Math.floor((c.high - low) / step));
    for (let b = from; b <= to; b++) volumes[b] += c.volume / (to - from + 1);
  }
  const total = volumes.reduce((s, v) => s + v, 0) || 1;
  return volumes.map((volume, b) => ({ low: low + b * step, high: low + (b + 1) * step, volume, share: volume / total }));
}

/** 로그 수익률 */
export function logReturns(closes) {
  return closes.slice(1).map((c, i) => Math.log(c / closes[i]));
}

/** 연 변동성 (하루 로그 수익률 표준편차 × √252) */
export function annualVolatility(closes) {
  const r = logReturns(closes);
  if (r.length < 2) return null;
  const mean = r.reduce((s, v) => s + v, 0) / r.length;
  return Math.sqrt((r.reduce((s, v) => s + (v - mean) ** 2, 0) / (r.length - 1)) * 252);
}

/**
 * 최대 낙폭: 앞선 최고점에서 가장 많이 떨어졌던 비율과, 지금 최고점에서 떨어져 있는 비율
 * @returns {{ maxDrawdown: number, peak: number, trough: number, current: number }} 비율은 0 이하
 */
export function maxDrawdown(closes) {
  let peak = 0;
  let worst = { maxDrawdown: 0, peak: 0, trough: 0 };
  closes.forEach((c, i) => {
    if (c > closes[peak]) peak = i;
    const dd = c / closes[peak] - 1;
    if (dd < worst.maxDrawdown) worst = { maxDrawdown: dd, peak, trough: i };
  });
  return { ...worst, current: closes.at(-1) / closes[peak] - 1 };
}

/** 날짜가 같은 날끼리 짝지은 두 종목의 하루 수익률 */
export function pairedReturns(a, b) {
  const byDate = new Map(b.map((c) => [c.date, c.close]));
  const pairs = [];
  let prev = null;
  for (const c of a) {
    const other = byDate.get(c.date);
    if (other === undefined) continue;
    if (prev) pairs.push([Math.log(c.close / prev[0]), Math.log(other / prev[1])]);
    prev = [c.close, other];
  }
  return pairs;
}

/** 상관계수 (−1 ~ 1) */
export function correlation(pairs) {
  if (pairs.length < 3) return null;
  const n = pairs.length;
  const ma = pairs.reduce((s, p) => s + p[0], 0) / n;
  const mb = pairs.reduce((s, p) => s + p[1], 0) / n;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (const [x, y] of pairs) {
    sab += (x - ma) * (y - mb);
    saa += (x - ma) ** 2;
    sbb += (y - mb) ** 2;
  }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : null;
}

/** 베타: 시장(benchmark)이 1% 움직일 때 종목이 평균 몇 % 움직였는지 */
export function beta(candles, benchmark) {
  const pairs = pairedReturns(candles, benchmark);
  if (pairs.length < 20) return null;
  const n = pairs.length;
  const ma = pairs.reduce((s, p) => s + p[0], 0) / n;
  const mb = pairs.reduce((s, p) => s + p[1], 0) / n;
  let cov = 0;
  let varB = 0;
  for (const [x, y] of pairs) {
    cov += (x - ma) * (y - mb);
    varB += (y - mb) ** 2;
  }
  return { beta: varB > 0 ? cov / varB : null, correlation: correlation(pairs), samples: n };
}

/**
 * 여러 종목을 첫 공통 날짜의 종가 = 100으로 맞춘다 (종목 비교)
 * @param {{ date: string, close: number }[][]} seriesList
 * @returns {{ date: string, value: number }[][]} 공통 시작일 이후 각 종목의 지수
 */
export function normalizeToHundred(seriesList) {
  const common = seriesList.map((s) => new Set(s.map((c) => c.date))).reduce((a, b) => new Set([...a].filter((d) => b.has(d))));
  const start = [...common].sort()[0];
  return seriesList.map((candles) => {
    const base = candles.find((c) => c.date === start)?.close;
    return base ? candles.filter((c) => c.date >= start).map((c) => ({ date: c.date, value: (c.close / base) * 100 })) : [];
  });
}
