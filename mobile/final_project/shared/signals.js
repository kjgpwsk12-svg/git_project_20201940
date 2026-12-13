// "지금 이 종목 상태" 신호 요약: 여러 지표를 사람이 읽는 한 줄씩으로 바꾼다.
// tone은 해석 방향이다 — up(상승 쪽), down(하락 쪽), warn(과열·주의), neutral(중립)
import { bollinger, crossovers, macd, rsi, sma, volumeSpikes } from "./technical.js";

const pctText = (ratio) => `${ratio >= 0 ? "+" : ""}${(ratio * 100).toFixed(1)}%`;

/**
 * @param {{ date: string, high: number, low: number, close: number, volume: number }[]} candles
 * @param {{ trend?: { pattern: string, breakout: string | null, position: number } | null,
 *           patternInfo?: { name: string, bias: string } | null,
 *           forecast?: { upProbability: number, horizon: number } | null }} extra 추세선·예측선 결과(있으면)
 * @returns {{ key: string, label: string, value: string, tone: "up" | "down" | "warn" | "neutral", detail: string }[]}
 */
export function buildSignals(candles, extra = {}) {
  const closes = candles.map((c) => c.close);
  const last = closes.length - 1;
  const close = closes[last];
  const out = [];

  // 1) 이동평균 배열과 위치
  const ma = Object.fromEntries([5, 20, 60, 120].map((n) => [n, sma(closes, n)]));
  const available = [5, 20, 60, 120].filter((n) => ma[n][last] !== null);
  if (available.length >= 3) {
    const values = available.map((n) => ma[n][last]);
    const ordered = values.every((v, i) => i === 0 || values[i - 1] > v);
    const reversed = values.every((v, i) => i === 0 || values[i - 1] < v);
    const above20 = ma[20][last] !== null && close > ma[20][last];
    out.push({
      key: "ma",
      label: "이동평균",
      value: ordered ? "정배열" : reversed ? "역배열" : above20 ? "20일선 위" : "20일선 아래",
      tone: ordered ? "up" : reversed ? "down" : above20 ? "up" : "down",
      detail: `${available.join("·")}일선${ordered ? "이 짧은 순서대로 위에 있어 상승 흐름이에요" : reversed ? "이 긴 순서대로 위에 있어 하락 흐름이에요" : "이 섞여 있어요"}. 현재가는 20일선 대비 ${pctText(close / ma[20][last] - 1)}.`,
    });
  }

  // 2) 최근 골든·데드크로스 (5/20일선, 20/60일선) — 20거래일 안에 생긴 것만
  const crosses = [
    ...crossovers(ma[5], ma[20]).map((c) => ({ ...c, pair: "5·20일선" })),
    ...crossovers(ma[20], ma[60]).map((c) => ({ ...c, pair: "20·60일선" })),
  ].filter((c) => last - c.index < 20);
  if (crosses.length) {
    const recent = crosses.reduce((a, b) => (b.index > a.index ? b : a));
    const golden = recent.type === "golden";
    out.push({
      key: "cross",
      label: "크로스",
      value: golden ? "골든크로스" : "데드크로스",
      tone: golden ? "up" : "down",
      detail: `${last - recent.index === 0 ? "오늘" : `${last - recent.index}거래일 전`} ${recent.pair}에서 ${golden ? "짧은 선이 긴 선을 위로" : "짧은 선이 긴 선을 아래로"} 뚫었어요.`,
    });
  }

  // 3) RSI
  const r = rsi(closes)[last];
  if (r !== null) {
    out.push({
      key: "rsi",
      label: "RSI (14)",
      value: `${r.toFixed(0)} · ${r >= 70 ? "과매수" : r <= 30 ? "과매도" : r >= 50 ? "매수 우위" : "매도 우위"}`,
      tone: r >= 70 ? "warn" : r <= 30 ? "warn" : r >= 50 ? "up" : "down",
      detail: r >= 70 ? "단기간 많이 올라 쉬어 갈 수 있는 구간이에요." : r <= 30 ? "단기간 많이 내려 반등이 나올 수 있는 구간이에요." : "과열도 침체도 아닌 구간이에요.",
    });
  }

  // 4) MACD
  const m = macd(closes);
  if (m.histogram[last] !== null && m.histogram[last - 1] !== null) {
    const above = m.macd[last] > m.signal[last];
    const rising = m.histogram[last] > m.histogram[last - 1];
    out.push({
      key: "macd",
      label: "MACD",
      value: above ? "시그널 위" : "시그널 아래",
      tone: above ? "up" : "down",
      detail: `상승·하락 힘(히스토그램)이 ${rising ? "커지고" : "줄고"} 있어요${above === rising ? "" : " — 방향이 바뀔 수 있어요"}.`,
    });
  }

  // 5) 볼린저 밴드 위치와 폭
  const bb = bollinger(closes);
  if (bb.upper[last] !== null) {
    const width = bb.upper[last] - bb.lower[last];
    const percentB = width > 0 ? (close - bb.lower[last]) / width : 0.5;
    const widths = bb.upper.map((u, i) => (u === null ? null : (u - bb.lower[i]) / bb.middle[i])).filter((v) => v !== null);
    const squeeze = widths.length >= 60 && widths.at(-1) <= Math.min(...widths.slice(-120)) * 1.1;
    out.push({
      key: "bollinger",
      label: "볼린저 밴드",
      value: percentB > 1 ? "상단 돌파" : percentB < 0 ? "하단 이탈" : squeeze ? "폭 수축" : `밴드 ${Math.round(percentB * 100)}% 위치`,
      tone: percentB > 1 || percentB < 0 ? "warn" : squeeze ? "neutral" : percentB >= 0.5 ? "up" : "down",
      detail: squeeze
        ? "밴드 폭이 최근 가장 좁아요. 조용한 뒤에는 큰 움직임이 나오기 쉬워요."
        : percentB > 1
          ? "평소 움직임 범위를 위로 벗어났어요. 강한 상승이지만 과열일 수 있어요."
          : percentB < 0
            ? "평소 움직임 범위를 아래로 벗어났어요. 급락했지만 반등이 나올 수 있어요."
            : "평소 움직임 범위 안에 있어요.",
    });
  }

  // 6) 거래량
  if (candles.length > 20) {
    const avg = candles.slice(-21, -1).reduce((s, c) => s + c.volume, 0) / 20;
    const ratio = avg > 0 ? candles[last].volume / avg : 1;
    const spikes = volumeSpikes(candles).filter((s) => last - s.index < 10).length;
    const up = close >= closes[last - 1];
    out.push({
      key: "volume",
      label: "거래량",
      value: `평소의 ${ratio.toFixed(1)}배`,
      tone: ratio >= 2 ? (up ? "up" : "down") : "neutral",
      detail: `${ratio >= 2 ? `거래가 크게 늘며 ${up ? "올랐어요" : "내렸어요"}. 많은 사람이 움직였다는 뜻이에요.` : "평소와 비슷한 거래량이에요."} 최근 10거래일 중 급증한 날 ${spikes}번.`,
    });
  }

  // 7) 기간 최고·최저 대비 위치
  const high = Math.max(...candles.map((c) => c.high));
  const low = Math.min(...candles.map((c) => c.low));
  const fromHigh = close / high - 1;
  out.push({
    key: "range",
    label: `${candles.length}일 범위`,
    value: `고점 대비 ${pctText(fromHigh)}`,
    tone: fromHigh > -0.05 ? "up" : close / low - 1 < 0.05 ? "down" : "neutral",
    detail: `기간 최고가에서 ${pctText(fromHigh)}, 최저가에서 ${pctText(close / low - 1)} 떨어져 있어요.`,
  });

  // 8) 추세선 형성
  if (extra.trend && extra.patternInfo) {
    const t = extra.trend;
    out.push({
      key: "trend",
      label: "추세선 형성",
      value: t.breakout === "above" ? `${extra.patternInfo.name} · 저항 돌파` : t.breakout === "below" ? `${extra.patternInfo.name} · 지지 이탈` : extra.patternInfo.name,
      tone: t.breakout === "above" ? "up" : t.breakout === "below" ? "down" : extra.patternInfo.bias === "neutral" ? "neutral" : extra.patternInfo.bias,
      detail: `고점·저점을 이은 선의 모양이에요. 현재가는 지지선~저항선 사이 ${Math.round(Math.min(1, Math.max(0, t.position)) * 100)}% 높이에 있어요.`,
    });
  }

  // 9) 예측선 상승 확률
  if (extra.forecast) {
    const p = extra.forecast.upProbability;
    out.push({
      key: "forecast",
      label: `${extra.forecast.horizon}거래일 뒤`,
      value: `오를 확률 ${Math.round(p * 100)}%`,
      tone: p >= 0.55 ? "up" : p <= 0.45 ? "down" : "neutral",
      detail: "과거 추세·변동성으로 계산한 확률 예측선 기준이에요. 50% 근처면 방향을 말하기 어렵다는 뜻이에요.",
    });
  }

  return out;
}

/** 신호 개수 집계 */
export function tallySignals(signals) {
  const count = { up: 0, down: 0, warn: 0, neutral: 0 };
  for (const s of signals) count[s.tone]++;
  return count;
}
