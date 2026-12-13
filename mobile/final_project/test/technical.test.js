import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextWeekdays } from "../shared/forecast.js";
import { buildSignals, tallySignals } from "../shared/signals.js";
import {
  annualVolatility,
  beta,
  bollinger,
  crossovers,
  ema,
  macd,
  maxDrawdown,
  rsi,
  sma,
  volumeProfile,
  volumeSpikes,
} from "../shared/technical.js";

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const candlesOf = (closes, volume = () => 100) =>
  nextWeekdays("2026-01-02", closes.length).map((date, i) => ({
    date,
    open: closes[i],
    high: closes[i] + 1,
    low: closes[i] - 1,
    close: closes[i],
    volume: volume(i),
  }));

describe("이동평균", () => {
  it("sma는 앞부분을 null로 두고 평균을 낸다", () => {
    assert.deepEqual(sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  });
  it("ema는 단순 평균에서 시작한다", () => {
    const out = ema([1, 2, 3, 4], 3);
    assert.deepEqual(out.slice(0, 3), [null, null, 2]);
    near(out[3], 4 * 0.5 + 2 * 0.5);
  });
  it("골든·데드크로스를 찾는다", () => {
    const fast = [1, 2, 3, 2, 1];
    const slow = [2, 2, 2, 2, 2];
    assert.deepEqual(crossovers(fast, slow), [
      { index: 2, type: "golden" },
      { index: 4, type: "dead" },
    ]);
  });
});

describe("RSI·MACD·볼린저", () => {
  it("계속 오르면 RSI 100, 계속 내리면 0", () => {
    near(rsi(Array.from({ length: 30 }, (_, i) => 100 + i)).at(-1), 100);
    near(rsi(Array.from({ length: 30 }, (_, i) => 100 - i)).at(-1), 0);
  });
  it("RSI는 0~100 사이", () => {
    const values = rsi(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i) * 5)).filter((v) => v !== null);
    for (const v of values) assert.ok(v >= 0 && v <= 100);
  });
  it("오르는 주가의 MACD는 양수", () => {
    const m = macd(Array.from({ length: 60 }, (_, i) => 100 * 1.01 ** i));
    assert.ok(m.macd.at(-1) > 0);
    assert.equal(m.histogram[30], null);
    assert.ok(m.histogram.at(-1) !== null);
  });
  it("변동이 없으면 볼린저 밴드 폭은 0", () => {
    const b = bollinger(new Array(25).fill(50));
    near(b.upper.at(-1), 50);
    near(b.lower.at(-1), 50);
  });
});

describe("거래량", () => {
  it("평소의 2배 이상인 날을 찾는다", () => {
    const candles = candlesOf(new Array(30).fill(100), (i) => (i === 25 ? 300 : 100));
    assert.deepEqual(volumeSpikes(candles).map((s) => s.index), [25]);
  });
  it("매물대 비율의 합은 1이고, 오래 머문 가격대가 가장 크다", () => {
    const closes = [...new Array(40).fill(100), ...Array.from({ length: 10 }, (_, i) => 110 + i * 3)];
    const profile = volumeProfile(candlesOf(closes), 10);
    near(profile.reduce((s, b) => s + b.share, 0), 1);
    const top = profile.reduce((a, b) => (b.volume > a.volume ? b : a));
    assert.ok(top.low <= 100 && 100 <= top.high + 1);
  });
});

describe("위험 지표", () => {
  it("최대 낙폭과 현재 낙폭", () => {
    const dd = maxDrawdown([100, 120, 90, 110, 60, 80]);
    near(dd.maxDrawdown, 60 / 120 - 1);
    assert.equal(dd.peak, 1);
    assert.equal(dd.trough, 4);
    near(dd.current, 80 / 120 - 1);
  });
  it("변동이 없으면 연 변동성 0", () => {
    near(annualVolatility(new Array(30).fill(100)), 0);
  });
  it("시장의 두 배로 움직이면 베타 2, 상관 1", () => {
    const market = Array.from({ length: 40 }, (_, i) => 100 * Math.exp(0.01 * Math.sin(i)));
    const stock = market.map((m) => (m / 100) ** 2 * 100);
    const result = beta(candlesOf(stock), candlesOf(market));
    near(result.beta, 2, 1e-6);
    near(result.correlation, 1, 1e-6);
  });
  it("날짜가 맞는 날만 짝짓는다", () => {
    const a = candlesOf(Array.from({ length: 30 }, (_, i) => 100 + i));
    assert.equal(beta(a, a.slice(0, 10)), null);
  });
});

describe("buildSignals", () => {
  it("꾸준히 오르는 종목은 정배열·상승 쪽 신호가 많다", () => {
    const closes = Array.from({ length: 160 }, (_, i) => 100 * 1.004 ** i + Math.sin(i) * 0.5);
    const signals = buildSignals(candlesOf(closes));
    assert.equal(signals.find((s) => s.key === "ma").value, "정배열");
    const count = tallySignals(signals);
    assert.ok(count.up > count.down);
  });
  it("추세선·예측선 결과가 있으면 함께 보여준다", () => {
    const closes = Array.from({ length: 80 }, (_, i) => 100 + i * 0.1);
    const signals = buildSignals(candlesOf(closes), {
      trend: { pattern: "up-channel", breakout: null, position: 0.4 },
      patternInfo: { name: "상승 채널", bias: "up" },
      forecast: { upProbability: 0.62, horizon: 20 },
    });
    assert.equal(signals.find((s) => s.key === "trend").tone, "up");
    assert.equal(signals.find((s) => s.key === "forecast").value, "오를 확률 62%");
  });
  it("봉이 적어도 계산할 수 있는 것만 보여준다", () => {
    const signals = buildSignals(candlesOf([100, 101, 102, 101, 103]));
    assert.deepEqual(signals.map((s) => s.key), ["range"]);
  });
});

describe("normalizeToHundred", () => {
  it("첫 공통 날짜를 100으로 맞춘다", async () => {
    const { normalizeToHundred } = await import("../shared/technical.js");
    const a = candlesOf([10, 20, 30, 40]);
    const b = candlesOf([100, 50, 25]).map((c, i) => ({ ...c, date: a[i + 1].date }));
    const [na, nb] = normalizeToHundred([a, b]);
    assert.deepEqual(na.map((p) => p.value), [100, 150, 200]);
    assert.deepEqual(nb.map((p) => p.value), [100, 50, 25]);
  });
});
