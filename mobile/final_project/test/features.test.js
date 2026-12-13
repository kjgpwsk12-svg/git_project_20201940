import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALERT_TYPES, describeAlert, evaluateAlerts, validateAlert } from "../shared/alerts.js";
import { nextWeekdays } from "../shared/forecast.js";
import { mergeQuote, sameCandles } from "../shared/live.js";
import { PAPER_START_CASH, createPaperAccount, holdingQuantity, placeOrder, valuePaperAccount } from "../shared/paper.js";
import { SCREENER_PRESETS, screen } from "../shared/screener.js";
import { buildSnapshot } from "../shared/snapshot.js";
import { reviewTrades } from "../shared/trade-review.js";

/** 사인 파동 + 완만한 상승 일봉 */
function wave(count, { slope = 0.1, amp = 8 } = {}) {
  return nextWeekdays("2026-01-02", count).map((date, i) => {
    const close = 100 + slope * i + amp * Math.sin((2 * Math.PI * i) / 16);
    return { date, open: close, high: close + 0.5, low: close - 0.5, close, volume: 1000 };
  });
}

describe("mergeQuote", () => {
  const candles = wave(5);
  const last = candles.at(-1);

  it("오늘 봉이면 종가·고가·저가·거래량을 고친다", () => {
    const next = mergeQuote(candles, { price: last.high + 3, volume: 5000 }, last.date, true);
    assert.equal(next.length, candles.length);
    assert.equal(next.at(-1).close, last.high + 3);
    assert.equal(next.at(-1).high, last.high + 3);
    assert.equal(next.at(-1).low, last.low);
    assert.equal(next.at(-1).volume, 5000);
    assert.equal(candles.at(-1).close, last.close, "원래 배열은 그대로");
  });

  it("바뀐 게 없으면 null", () => {
    assert.equal(mergeQuote(candles, { price: last.close, volume: last.volume }, last.date, true), null);
  });

  it("장중에 새 날이면 봉을 더하고, 장이 닫혀 있으면 더하지 않는다", () => {
    assert.equal(mergeQuote(candles, { price: 120 }, "2099-01-01", true).length, candles.length + 1);
    assert.equal(mergeQuote(candles, { price: 120 }, "2099-01-01", false), null);
  });

  it("sameCandles", () => {
    assert.ok(sameCandles(candles, [...candles]));
    assert.ok(!sameCandles(candles, mergeQuote(candles, { price: 1 }, last.date, true)));
  });
});

describe("buildSnapshot", () => {
  it("상태 수치를 계산한다", () => {
    const s = buildSnapshot(wave(120));
    assert.equal(typeof s.price, "number");
    assert.ok(s.rsi >= 0 && s.rsi <= 100);
    assert.ok(s.trend && typeof s.trend.name === "string");
    assert.ok(s.upProbability >= 0 && s.upProbability <= 1);
    assert.ok(s.fromHigh <= 0 && s.fromLow >= 0);
    assert.equal(s.volumeRatio, 1);
  });

  it("봉이 적어도 오류 없이 가능한 값만 채운다", () => {
    const s = buildSnapshot(wave(10));
    assert.equal(s.trend, null);
    assert.equal(s.rsi, null);
    assert.equal(s.upProbability, null);
  });
});

describe("alerts", () => {
  const snapshot = { date: "2026-03-02", price: 105, changePercent: -6, rsi: 25, volumeRatio: 3, cross: { type: "golden", daysAgo: 0 }, trend: { name: "상승 채널", breakout: "below" } };
  const alert = (type, value, extra = {}) => ({ id: type, symbolId: "KR.005930", type, value, enabled: true, ...extra });

  it("조건을 만족하는 알림만 울리고, 한 번 알림은 꺼진다", () => {
    const { alerts, fired } = evaluateAlerts(
      [alert("price-above", 100), alert("price-above", 110), alert("rsi-below", 30), alert("change-below", 5), alert("break-support"), alert("golden-cross"), alert("volume-spike", 2)],
      { "KR.005930": snapshot },
      "2026-03-02T01:00:00Z",
    );
    assert.deepEqual(fired.map((f) => f.alertId), ["price-above", "rsi-below", "change-below", "break-support", "golden-cross", "volume-spike"]);
    assert.equal(alerts[0].enabled, false);
    assert.equal(alerts[1].enabled, true);
    assert.match(fired[0].message, /105원/);
  });

  it("반복 알림은 같은 거래일에 한 번만 울린다", () => {
    const first = evaluateAlerts([alert("rsi-below", 30, { repeat: true })], { "KR.005930": snapshot }, "t1");
    assert.equal(first.fired.length, 1);
    assert.equal(first.alerts[0].enabled, true);
    const second = evaluateAlerts(first.alerts, { "KR.005930": snapshot }, "t2");
    assert.equal(second.fired.length, 0);
    const nextDay = evaluateAlerts(first.alerts, { "KR.005930": { ...snapshot, date: "2026-03-03" } }, "t3");
    assert.equal(nextDay.fired.length, 1);
  });

  it("꺼진 알림이나 상태가 없는 종목은 건너뛴다", () => {
    const { fired } = evaluateAlerts([alert("rsi-below", 30, { enabled: false }), { ...alert("rsi-below", 30), symbolId: "US.NAS.AAPL" }], { "KR.005930": snapshot }, "t");
    assert.equal(fired.length, 0);
  });

  it("입력 확인과 설명", () => {
    assert.equal(validateAlert({ type: "nope" }), "알림 조건을 골라 주세요.");
    assert.ok(validateAlert({ type: "price-above", value: -1 }));
    assert.ok(validateAlert({ type: "rsi-below", value: 120 }));
    assert.equal(validateAlert({ type: "break-support" }), null);
    assert.equal(describeAlert({ type: "rsi-below", value: 30 }), "RSI 30 이하");
    for (const def of Object.values(ALERT_TYPES)) assert.equal(typeof def.label, "string");
  });
});

describe("screen", () => {
  const base = { price: 100, changePercent: 1, rsi: 50, aboveMa20: true, cross: null, volumeRatio: 1, fromHigh: -0.1, upProbability: 0.5, tally: { up: 1, down: 0, warn: 0, neutral: 0 }, trend: { pattern: "up-channel", bias: "up", position: 0.5, breakout: null } };
  const rows = [
    { id: "A", market: "KR", snapshot: base },
    { id: "B", market: "US", snapshot: { ...base, rsi: 28, aboveMa20: false, trend: { ...base.trend, pattern: "falling-wedge", position: 0.1 } } },
    { id: "C", market: "KR", snapshot: { ...base, volumeRatio: 3, trend: { ...base.trend, breakout: "above", bias: "down", pattern: "rising-wedge" } } },
    { id: "D", market: "KR", snapshot: null },
  ];
  const ids = (f) => screen(rows, f).map((r) => r.id);

  it("조건 없이는 상태가 있는 종목 전부", () => assert.deepEqual(ids({}), ["A", "B", "C"]));
  it("시장", () => assert.deepEqual(ids({ market: "US" }), ["B"]));
  it("프리셋은 모두 만족해야 한다", () => {
    assert.deepEqual(ids({ presets: ["oversold"] }), ["B"]);
    assert.deepEqual(ids({ presets: ["breakout", "volume"] }), ["C"]);
    assert.deepEqual(ids({ presets: ["squeeze"] }), ["B", "C"]);
  });
  it("숫자 조건 (빈 값은 무시)", () => {
    assert.deepEqual(ids({ rsiMax: 30 }), ["B"]);
    assert.deepEqual(ids({ rsiMin: "", minVolumeRatio: 2 }), ["C"]);
    assert.deepEqual(ids({ rsiMax: " " }), ["A", "B", "C"], "공백만 있으면 조건이 아니다");
    assert.deepEqual(ids({ bias: "down" }), ["C"]);
  });
  it("모든 프리셋에 설명이 있다", () => {
    for (const p of SCREENER_PRESETS) assert.ok(p.label && p.description);
  });
});

describe("reviewTrades", () => {
  const candles = wave(120);
  const at = (i) => candles[i];

  it("거래 당시 상황과 이후 수익률을 계산한다", () => {
    const { trades, summary } = reviewTrades(candles, [
      { date: at(40).date, type: "buy", quantity: 10, price: at(40).close },
      { date: at(60).date, type: "sell", quantity: 10, price: at(60).close },
      { date: at(110).date, type: "buy", quantity: 1, price: at(110).close },
    ]);
    assert.equal(trades.length, 3);
    const t = trades[0];
    assert.equal(t.candleDate, at(40).date);
    assert.ok(Math.abs(t.after[5] - (at(45).close / at(40).close - 1)) < 1e-12);
    assert.ok(Math.abs(t.after[20] - (at(60).close / at(40).close - 1)) < 1e-12);
    assert.equal(trades[2].after[20], null, "아직 20거래일이 안 지났다");
    assert.equal(summary.buys, 2);
    assert.equal(summary.sells, 1);
    assert.ok(summary.notes.length > 0);
  });

  it("오른 뒤 산 거래는 추격 매수로 표시한다", () => {
    // 사인 파동이 오르는 구간 끝(꼭대기 직전)
    const top = candles.findIndex((c, i) => i > 20 && i % 16 === 4);
    const { trades } = reviewTrades(candles, [{ date: at(top).date, type: "buy", quantity: 1, price: at(top).close }]);
    assert.ok(trades[0].tags.includes("추격 매수"), trades[0].tags.join());
  });

  it("휴일 거래는 다음 거래일에 맞추고, 차트 밖·가격 없는 거래는 뺀다", () => {
    // candles[4]=2026-01-09(금), candles[5]=2026-01-12(월): 1월 10일(토) 거래는 12일에 맞춘다
    const { trades } = reviewTrades(candles, [
      { date: "2026-01-10", type: "buy", quantity: 1, price: 100 },
      { date: "2020-01-01", type: "buy", quantity: 1, price: 50 },
      { date: "2099-01-01", type: "buy", quantity: 1, price: 100 },
      { date: at(8).date, type: "buy", quantity: 1, price: 0 },
      { date: at(3).date, type: "dividend", quantity: 0, price: 0 },
    ]);
    assert.deepEqual(trades.map((t) => t.candleDate), ["2026-01-12"]);
  });

  it("직전 5거래일 수익률은 6번째 봉부터 계산한다", () => {
    const { trades } = reviewTrades(candles, [
      { date: at(5).date, type: "buy", quantity: 1, price: at(5).close },
      { date: at(6).date, type: "buy", quantity: 1, price: at(6).close },
    ]);
    assert.equal(trades[0].runUp, null);
    assert.ok(Math.abs(trades[1].runUp - (at(5).close / at(0).close - 1)) < 1e-12);
  });

  it("거래가 없으면 요약이 없다", () => {
    assert.equal(reviewTrades(candles, []).summary, null);
  });
});

describe("모의 투자", () => {
  it("사고팔면 현금과 보유 수량이 바뀐다 (수수료·세금 포함)", () => {
    let account = createPaperAccount();
    ({ account } = placeOrder(account, { symbolId: "KR.005930", side: "buy", quantity: 10, price: 70000 }));
    assert.equal(holdingQuantity(account, "KR.005930"), 10);
    assert.ok(Math.abs(account.cash - (PAPER_START_CASH - 700000 * 1.00015)) < 1e-6);
    ({ account } = placeOrder(account, { symbolId: "KR.005930", side: "sell", quantity: 4, price: 80000 }));
    assert.equal(holdingQuantity(account, "KR.005930"), 6);
    assert.ok(Math.abs(account.cash - (PAPER_START_CASH - 700000 * 1.00015 + 320000 * (1 - 0.00015 - 0.0018))) < 1e-6);

    const v = valuePaperAccount(account, { "KR.005930": 80000 }, 1400);
    assert.equal(v.rows[0].quantity, 6);
    assert.ok(Math.abs(v.equity - (account.cash + 480000)) < 1e-6);
    assert.ok(v.totalReturn > 0);
  });

  it("달러 종목은 환율로 원화 현금에서 뺀다", () => {
    const { account } = placeOrder(createPaperAccount(), { symbolId: "US.NAS.AAPL", side: "buy", quantity: 2, price: 200, usdKrw: 1400 });
    assert.ok(Math.abs(account.cash - (PAPER_START_CASH - 400 * 1.0025 * 1400)) < 1e-6);
    const v = valuePaperAccount(account, { "US.NAS.AAPL": 200 }, 1400);
    assert.ok(Math.abs(v.equity - (account.cash + 400 * 1400)) < 1e-6);
  });

  it("잘못된 주문은 거절한다", () => {
    const account = createPaperAccount(1000);
    assert.match(placeOrder(account, { symbolId: "KR.005930", side: "buy", quantity: 1, price: 70000 }).error, /잔액/);
    assert.match(placeOrder(account, { symbolId: "KR.005930", side: "sell", quantity: 1, price: 100 }).error, /보유 수량/);
    assert.match(placeOrder(account, { symbolId: "KR.005930", side: "buy", quantity: 1.5, price: 100 }).error, /정수/);
    assert.match(placeOrder(account, { symbolId: "US.NAS.AAPL", side: "buy", quantity: 1, price: 1 }).error, /환율/);
    assert.match(placeOrder(account, { symbolId: "US.NAS.AAPL", side: "buy", quantity: 1, price: 1, usdKrw: 0 }).error, /환율/);
    assert.match(placeOrder(account, { symbolId: "US.NAS.AAPL", side: "buy", quantity: 1, price: 1, usdKrw: NaN }).error, /환율/);
  });

  it("현재가·환율이 없는 종목은 산 금액으로 넣어 총자산이 줄어 보이지 않는다", () => {
    const { account } = placeOrder(createPaperAccount(), { symbolId: "US.NAS.AAPL", side: "buy", quantity: 2, price: 200, usdKrw: 1400 });
    const v = valuePaperAccount(account, { "US.NAS.AAPL": 200 }, null);
    assert.equal(v.unpriced, 1);
    assert.ok(Math.abs(v.equity - PAPER_START_CASH) < 1e-6);
  });
});
