import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BANDS, QUANTILES, backtestForecast, nextWeekdays, normalQuantile, probabilisticForecast } from "../shared/forecast.js";

/** 2026-01-05(월)부터 평일마다 close(i)인 봉 count개 */
const series = (count, close) => {
  const dates = nextWeekdays("2026-01-02", count);
  return dates.map((date, i) => ({ date, open: close(i), high: close(i), low: close(i), close: close(i), volume: 1 }));
};

/** 같은 씨앗이면 같은 값을 내는 난수 (mulberry32) */
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 하루 변동성 sigma인 무작위 걸음 주가 */
function randomWalk(count, sigma, seed, drift = 0) {
  const rand = seeded(seed);
  let price = 10000;
  return series(count, () => {
    const z = normalQuantile(Math.min(0.999999, Math.max(1e-6, rand())));
    price *= Math.exp(drift + sigma * z);
    return price;
  });
}

describe("nextWeekdays", () => {
  it("주말을 건너뛴다", () => {
    // 2026-10-09(금) 다음은 10-12(월)
    assert.deepEqual(nextWeekdays("2026-10-09", 3), ["2026-10-12", "2026-10-13", "2026-10-14"]);
  });
});

describe("normalQuantile", () => {
  it("알려진 값과 맞는다", () => {
    assert.ok(Math.abs(normalQuantile(0.5)) < 1e-9);
    assert.ok(Math.abs(normalQuantile(0.975) - 1.959964) < 1e-5);
    assert.ok(Math.abs(normalQuantile(0.05) + 1.644854) < 1e-5);
    assert.ok(Math.abs(normalQuantile(0.01) + 2.326348) < 1e-5);
  });
});

describe("probabilisticForecast", () => {
  it("봉이 30개보다 적으면 계산하지 않는다", () => {
    assert.equal(probabilisticForecast(series(29, () => 100)), null);
  });

  it("현재가에서 시작해 horizon만큼 이어진다", () => {
    const candles = randomWalk(120, 0.02, 1);
    const result = probabilisticForecast(candles, { horizon: 10 });
    assert.equal(result.dates.length, 11);
    assert.equal(result.dates[0], candles.at(-1).date);
    assert.equal(result.dates[1], nextWeekdays(candles.at(-1).date, 1)[0]);
    for (const q of QUANTILES) {
      assert.equal(result.quantiles[q].length, 11);
      assert.equal(result.quantiles[q][0], candles.at(-1).close);
    }
  });

  it("분위수 선은 서로 엇갈리지 않고, 멀리 갈수록 범위가 넓어진다", () => {
    const result = probabilisticForecast(randomWalk(160, 0.025, 7), { horizon: 60 });
    for (let h = 1; h <= 60; h++) {
      for (let i = 1; i < QUANTILES.length; i++) {
        assert.ok(result.quantiles[QUANTILES[i]][h] > result.quantiles[QUANTILES[i - 1]][h]);
      }
      const width = (h) => result.quantiles[95][h] - result.quantiles[5][h];
      if (h > 1) assert.ok(width(h) > width(h - 1));
    }
  });

  it("변동이 없으면 모든 선이 현재가에 머문다", () => {
    const result = probabilisticForecast(series(60, () => 100));
    for (const q of QUANTILES) for (const v of result.quantiles[q]) assert.ok(Math.abs(v - 100) < 1e-9);
  });

  it("뚜렷한 상승 추세는 반영하고, 추세가 없으면 거의 반영하지 않는다", () => {
    const trending = probabilisticForecast(randomWalk(120, 0.01, 3, 0.004));
    assert.ok(trending.trendTrust > 0.8);
    assert.ok(trending.dailyDrift > 0.002);
    assert.ok(trending.upProbability > 0.6);

    const flat = probabilisticForecast(series(120, (i) => 100 + (i % 2 ? 2 : -2)));
    assert.ok(Math.abs(flat.dailyDrift) < 1e-4);
    assert.ok(Math.abs(flat.upProbability - 0.5) < 0.05);
  });

  it("최근 변동성이 커지면 범위가 넓어진다", () => {
    const calm = randomWalk(120, 0.01, 11);
    const rand = seeded(12);
    // 같은 흐름 뒤에 크게 흔들린 20일을 붙인다
    let price = calm.at(-1).close;
    const stormy = calm.concat(
      nextWeekdays(calm.at(-1).date, 20).map((date) => {
        price *= Math.exp(0.05 * normalQuantile(Math.min(0.999, Math.max(0.001, rand()))));
        return { date, open: price, high: price, low: price, close: price, volume: 1 };
      }),
    );
    const width = (r) => r.quantiles[90].at(-1) / r.quantiles[10].at(-1);
    const a = probabilisticForecast(calm.slice(-120));
    const b = probabilisticForecast(stormy.slice(-120));
    assert.ok(b.volatilityNow > b.volatilityLong);
    assert.ok(width(b) > width(a));
  });
});

describe("backtestForecast", () => {
  it("시험할 데이터가 부족하면 null", () => {
    assert.equal(backtestForecast(randomWalk(80, 0.02, 5), { horizon: 20 }), null);
  });

  it("무작위 걸음에서 범위 적중률이 범위 크기와 비슷하다", () => {
    // 여러 종목을 모아 보면 80% 범위에 대략 80%가 들어와야 한다
    const totals = Object.fromEntries(Object.keys(BANDS).map((k) => [k, 0]));
    let runs = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const result = backtestForecast(randomWalk(260, 0.02, seed), { horizon: 5 });
      for (const k of Object.keys(BANDS)) totals[k] += result.coverage[k];
      runs++;
    }
    assert.ok(Math.abs(totals[50] / runs - 0.5) < 0.1);
    assert.ok(Math.abs(totals[80] / runs - 0.8) < 0.08);
    assert.ok(Math.abs(totals[90] / runs - 0.9) < 0.06);
  });

  it("봉이 늘면 시험 횟수도 늘어난다", () => {
    const candles = randomWalk(140, 0.02, 9);
    const a = backtestForecast(candles.slice(0, 120), { horizon: 5 });
    const b = backtestForecast(candles, { horizon: 5 });
    assert.ok(b.samples > a.samples);
    assert.ok(Number.isFinite(a.error) && Number.isFinite(b.naiveError));
  });
});
