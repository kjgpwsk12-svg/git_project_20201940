import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextWeekdays, probabilisticForecast } from "../shared/forecast.js";
import { analyzeTrend, findPivots, linkTrendForecast, pivotWindowFor } from "../shared/trendlines.js";

/** 위 선 top(i)과 아래 선 bottom(i) 사이를 16봉 주기로 오가는 봉 count개 */
function between(count, top, bottom) {
  const dates = nextWeekdays("2026-01-02", count);
  return dates.map((date, i) => {
    const mid = (top(i) + bottom(i)) / 2;
    const amp = (top(i) - bottom(i)) / 2;
    const close = mid + amp * Math.sin((2 * Math.PI * i) / 16);
    return { date, open: close, high: close + 0.3, low: close - 0.3, close, volume: 1 };
  });
}

describe("findPivots", () => {
  it("앞뒤보다 높은 고점과 낮은 저점을 찾는다", () => {
    const candles = between(64, () => 110, () => 90);
    const { highs, lows } = findPivots(candles, 5);
    // sin 주기 16: 꼭대기는 20, 36, 52번째, 바닥은 12, 28, 44번째 (4·60은 앞뒤 봉이 모자라 제외)
    assert.deepEqual(highs, [20, 36, 52]);
    assert.deepEqual(lows, [12, 28, 44]);
  });
});

describe("analyzeTrend 형성 판별", () => {
  const cases = [
    ["up-channel", (i) => 110 + 0.5 * i, (i) => 90 + 0.5 * i],
    ["down-channel", (i) => 210 - 0.5 * i, (i) => 190 - 0.5 * i],
    ["range", () => 110, () => 90],
    ["ascending-triangle", () => 110, (i) => 80 + 0.3 * i],
    ["descending-triangle", (i) => 120 - 0.3 * i, () => 90],
    ["symmetric-triangle", (i) => 115 - 0.15 * i, (i) => 85 + 0.15 * i],
    ["rising-wedge", (i) => 100 + 0.3 * i, (i) => 75 + 0.55 * i],
    ["falling-wedge", (i) => 225 - 0.55 * i, (i) => 200 - 0.3 * i],
    ["broadening", (i) => 105 + 0.15 * i, (i) => 95 - 0.15 * i],
  ];
  for (const [pattern, top, bottom] of cases) {
    it(pattern, () => {
      assert.equal(analyzeTrend(between(80, top, bottom)).pattern, pattern);
    });
  }
});

describe("analyzeTrend", () => {
  it("봉이 부족하면 null", () => {
    assert.equal(analyzeTrend(between(25, () => 110, () => 90)), null);
  });

  it("선을 미래 날짜까지 늘리고 꼭짓점을 계산한다", () => {
    const candles = between(80, (i) => 115 - 0.15 * i, (i) => 85 + 0.15 * i);
    const trend = analyzeTrend(candles, { future: 30 });
    assert.equal(trend.split, 79);
    assert.equal(trend.dates.length, 80 + 30);
    assert.equal(trend.dates[80], nextWeekdays(candles.at(-1).date, 1)[0]);
    assert.equal(trend.resistance.length, trend.dates.length);
    // 두 선은 i=100에서 만난다 → 마지막 봉(79) 뒤 약 21거래일
    assert.ok(Math.abs(trend.apexIn - 21) <= 2);
    assert.ok(trend.position >= 0 && trend.position <= 1);
  });

  it("저항선 위로 마감하면 돌파로 표시한다", () => {
    const candles = between(80, () => 110, () => 90);
    const last = candles.at(-1);
    candles[candles.length - 1] = { ...last, open: 115, high: 116, low: 114, close: 115 };
    assert.equal(analyzeTrend(candles).breakout, "above");
  });
});

describe("추세선 시작점·기간·보정", () => {
  /** 사인 파동에 들쭉날쭉한 잡음을 더한 봉 (고점·저점이 선에서 조금씩 벗어난다) */
  function noisy(count) {
    const dates = nextWeekdays("2026-01-02", count);
    return dates.map((date, i) => {
      const close = 100 + 0.1 * i + 8 * Math.sin((2 * Math.PI * i) / 16) + 2 * Math.sin(i * 1.7);
      return { date, open: close, high: close + 0.5, low: close - 0.5, close, volume: 1 };
    });
  }

  it("저항선은 첫 고점, 지지선은 첫 저점에서 시작한다", () => {
    const trend = analyzeTrend(between(80, () => 110, () => 90));
    const firstHigh = trend.dates.indexOf(trend.pivots.highs[0].date);
    const firstLow = trend.dates.indexOf(trend.pivots.lows[0].date);
    assert.equal(trend.starts.resistance, firstHigh);
    assert.equal(trend.starts.support, firstLow);
    assert.equal(trend.resistance[firstHigh - 1], null);
    assert.equal(typeof trend.resistance[firstHigh], "number");
    assert.equal(trend.support[firstLow - 1], null);
    assert.equal(typeof trend.center[0], "number");
  });

  it("고점은 저항선을 넘지 않고 저점은 지지선을 깨지 않으며, 가장 바깥 점은 선에 닿는다", () => {
    const trend = analyzeTrend(noisy(120), { period: 80 });
    const index = (date) => trend.dates.indexOf(date);
    for (const p of trend.pivots.highs) assert.ok(p.price <= trend.resistance[index(p.date)] + 1e-9);
    for (const p of trend.pivots.lows) assert.ok(p.price >= trend.support[index(p.date)] - 1e-9);
    assert.ok(trend.pivots.highs.some((p) => Math.abs(p.price - trend.resistance[index(p.date)]) < 1e-9));
    assert.ok(trend.pivots.lows.some((p) => Math.abs(p.price - trend.support[index(p.date)]) < 1e-9));
    assert.equal(trend.touches.resistance, trend.pivots.highs.filter((p) => p.touch).length);
  });

  it("기간을 고르면 그 길이만큼 보고, 기간이 길수록 고점·저점 창을 넓힌다", () => {
    const candles = noisy(200);
    const windows = [40, 80, 160].map((period) => {
      const trend = analyzeTrend(candles, { period });
      assert.equal(trend.lookback, period);
      assert.equal(trend.period, period);
      assert.equal(trend.adjusted, false);
      return trend.pivotWindow;
    });
    assert.deepEqual(windows, [3, 5, 8]);
    assert.deepEqual([40, 80, 160].map(pivotWindowFor), [3, 5, 8]);
  });

  it("잘못된 기간 값은 자동으로 본다", () => {
    assert.equal(analyzeTrend(noisy(120), { period: "abc" }).period, "auto");
  });

  it("시세가 고른 기간보다 짧으면 있는 만큼만 본다", () => {
    assert.equal(analyzeTrend(noisy(100), { period: 160 }).lookback, 100);
  });

  it("자동은 80일부터 보고, 줄였으면 adjusted로 알린다", () => {
    const trend = analyzeTrend(between(100, () => 110, () => 90));
    assert.equal(trend.period, "auto");
    assert.equal(trend.lookback, 80);
    assert.equal(trend.adjusted, false);
  });

  it("시세가 80봉보다 짧으면 있는 만큼부터 보고, 그건 줄인 것으로 치지 않는다", () => {
    const trend = analyzeTrend(between(70, () => 110, () => 90));
    assert.equal(trend.lookback, 70);
    assert.equal(trend.adjusted, false);
  });
});

describe("linkTrendForecast", () => {
  it("저항선 위·사이·지지선 아래 확률의 합은 1이다", () => {
    const candles = between(120, (i) => 110 + 0.1 * i, (i) => 90 + 0.1 * i);
    const forecast = probabilisticForecast(candles, { horizon: 20 });
    const link = linkTrendForecast(analyzeTrend(candles, { future: 20 }), forecast);
    assert.ok(link.resistance > link.support);
    assert.ok(Math.abs(link.above + link.inside + link.below - 1) < 1e-9);
    for (const p of [link.above, link.inside, link.below]) assert.ok(p >= 0 && p <= 1);
  });
});
