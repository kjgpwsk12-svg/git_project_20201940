// 종목 스크리너: 종목 상태(snapshot) 목록에서 조건에 맞는 종목만 고른다.

/** 자주 쓰는 조건 묶음 */
export const SCREENER_PRESETS = [
  {
    id: "oversold",
    label: "과매도 반등 후보",
    description: "RSI 35 이하이면서 지지선 근처(선 사이 아래쪽 30%)거나 지지선을 막 벗어난 종목",
    test: (s) => s.rsi !== null && s.rsi <= 35 && !!s.trend && s.trend.position <= 0.3,
  },
  {
    id: "uptrend",
    label: "상승 추세",
    description: "20일선 위에 있고 추세선 형성이 상승 쪽(상승 채널·상승 삼각형·하락 쐐기)인 종목",
    test: (s) => s.aboveMa20 === true && s.trend?.bias === "up",
  },
  {
    id: "breakout",
    label: "저항선 돌파",
    description: "마지막 종가가 추세선 저항선 위로 올라선 종목",
    test: (s) => s.trend?.breakout === "above",
  },
  {
    id: "breakdown",
    label: "지지선 이탈",
    description: "마지막 종가가 추세선 지지선 아래로 내려간 종목",
    test: (s) => s.trend?.breakout === "below",
  },
  {
    id: "golden",
    label: "최근 골든크로스",
    description: "10거래일 안에 5일선이 20일선을 위로 뚫은 종목",
    test: (s) => s.cross?.type === "golden",
  },
  {
    id: "volume",
    label: "거래량 급증",
    description: "오늘 거래량이 직전 20일 평균의 2배 이상인 종목",
    test: (s) => s.volumeRatio !== null && s.volumeRatio >= 2,
  },
  {
    id: "near-high",
    label: "기간 최고가 근처",
    description: "기간 최고가에서 3% 안쪽에 있는 종목",
    test: (s) => s.fromHigh >= -0.03,
  },
  {
    id: "squeeze",
    label: "수렴 (삼각형·쐐기)",
    description: "고점과 저점의 폭이 좁아지는 형성 — 곧 한쪽으로 크게 움직이기 쉬운 종목",
    test: (s) => !!s.trend && /triangle|wedge/.test(s.trend.pattern),
  },
];

/**
 * @typedef {{ market?: "all" | "KR" | "US", presets?: string[], rsiMin?: number | null, rsiMax?: number | null,
 *             bias?: "all" | "up" | "down" | "neutral", minUpProbability?: number | null, minVolumeRatio?: number | null,
 *             changeMin?: number | null, changeMax?: number | null }} ScreenerFilters
 */

/**
 * @param {{ id: string, market: "KR" | "US", snapshot: ReturnType<import("./snapshot.js").buildSnapshot> }[]} rows
 * @param {ScreenerFilters} f 비어 있는 값은 조건에서 뺀다
 */
export function screen(rows, f = {}) {
  const presets = SCREENER_PRESETS.filter((p) => f.presets?.includes(p.id));
  const has = (v) => v !== null && v !== undefined && String(v).trim() !== "" && Number.isFinite(Number(v));
  return rows.filter(({ market, snapshot: s }) => {
    if (!s) return false;
    if (f.market && f.market !== "all" && market !== f.market) return false;
    if (!presets.every((p) => p.test(s))) return false;
    if (has(f.rsiMin) && (s.rsi === null || s.rsi < Number(f.rsiMin))) return false;
    if (has(f.rsiMax) && (s.rsi === null || s.rsi > Number(f.rsiMax))) return false;
    if (f.bias && f.bias !== "all" && s.trend?.bias !== f.bias) return false;
    if (has(f.minUpProbability) && (s.upProbability === null || s.upProbability * 100 < Number(f.minUpProbability))) return false;
    if (has(f.minVolumeRatio) && (s.volumeRatio === null || s.volumeRatio < Number(f.minVolumeRatio))) return false;
    if (has(f.changeMin) && (s.changePercent === null || s.changePercent < Number(f.changeMin))) return false;
    if (has(f.changeMax) && (s.changePercent === null || s.changePercent > Number(f.changeMax))) return false;
    return true;
  });
}

/** 정렬 기준: 표의 열 → 값 */
export const SORT_KEYS = {
  change: (s) => s.changePercent,
  rsi: (s) => s.rsi,
  position: (s) => s.trend?.position,
  up: (s) => s.upProbability,
  volume: (s) => s.volumeRatio,
  score: (s) => s.tally.up - s.tally.down,
};
