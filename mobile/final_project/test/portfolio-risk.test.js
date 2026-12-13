import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextWeekdays } from "../shared/forecast.js";
import { analyzePortfolio } from "../shared/portfolio-risk.js";

const dates = nextWeekdays("2026-01-02", 60);
const series = (f) => dates.map((date, i) => ({ date, close: f(i) }));
const wave = (i) => 100 * Math.exp(0.02 * Math.sin(i));

describe("analyzePortfolio", () => {
  it("한 종목뿐이면 경고하고 실질 종목 수는 1", () => {
    const result = analyzePortfolio([{ id: "A", name: "가", weight: 1 }], { A: series(wave) });
    assert.equal(result.effectiveCount, 1);
    assert.equal(result.notes[0].tone, "warn");
  });

  it("반대로 움직이는 두 종목을 반씩 들면 변동성이 거의 0", () => {
    const result = analyzePortfolio(
      [
        { id: "A", name: "가", weight: 0.5 },
        { id: "B", name: "나", weight: 0.5 },
      ],
      { A: series(wave), B: series((i) => 100 * Math.exp(-0.02 * Math.sin(i))) },
    );
    assert.ok(Math.abs(result.effectiveCount - 2) < 1e-9);
    assert.ok(result.volatility < 0.01);
    assert.ok(result.diversification > 0.95);
    assert.ok(result.correlations[0].value < -0.99);
  });

  it("똑같이 움직이는 종목은 분산 효과가 없고 경고한다", () => {
    const result = analyzePortfolio(
      [
        { id: "A", name: "가", weight: 0.7 },
        { id: "B", name: "나", weight: 0.3 },
      ],
      { A: series(wave), B: series((i) => 2 * wave(i)) },
    );
    assert.ok(Math.abs(result.diversification) < 1e-9);
    assert.ok(result.notes.some((n) => n.text.includes("거의 같이")));
    assert.ok(result.notes.some((n) => n.text.includes("비중이 70%")));
  });

  it("일봉이 없는 종목은 빼고 계산한다", () => {
    const result = analyzePortfolio(
      [
        { id: "A", name: "가", weight: 0.5 },
        { id: "B", name: "나", weight: 0.5 },
      ],
      { A: series(wave) },
    );
    assert.equal(result.effectiveCount, 1);
  });
});
