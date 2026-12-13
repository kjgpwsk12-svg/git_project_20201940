// 모의 투자: 가상 원화 계좌로 현재가에 사고팔아 본다. 계좌는 브라우저에 저장하고, 여기서는 계산만 한다.
// 보유·손익 계산은 포트폴리오(shared/portfolio.js)와 같은 규칙을 쓰도록 거래를 transactions 행 모양으로 바꿔 넘긴다.
import { computeHoldings, valuePortfolio } from "./portfolio.js";

export const PAPER_START_CASH = 10_000_000;

/** 수수료·세금 (모의 계산용 대략값) */
export const PAPER_COSTS = {
  KR: { fee: 0.00015, sellTax: 0.0018 }, // 증권사 수수료 0.015%, 증권거래세 0.18%
  US: { fee: 0.0025, sellTax: 0 }, // 해외주식 수수료 0.25%
};

export function createPaperAccount(cash = PAPER_START_CASH, nowIso = new Date().toISOString()) {
  return { version: 1, startCash: cash, cash, trades: [], createdAt: nowIso };
}

const marketOf = (symbolId) => (symbolId.startsWith("KR.") ? "KR" : "US");

/** 저장된 거래를 포트폴리오 계산용 행으로 */
export function paperRows(account) {
  return account.trades.map((t, i) => ({
    id: i + 1,
    seq: i,
    symbol_id: t.symbolId,
    type: t.side,
    quantity: t.quantity,
    price: t.price,
    fee: t.fee,
    tax: t.tax,
    currency: marketOf(t.symbolId) === "KR" ? "KRW" : "USD",
    fx_rate: t.fx ?? null,
    traded_at: t.at,
  }));
}

/** 주문 금액 계산 (원화). 달러 종목은 환율을 곱한다 */
export function quoteOrder({ symbolId, side, quantity, price, usdKrw }) {
  const market = marketOf(symbolId);
  const fx = market === "KR" ? 1 : usdKrw;
  const gross = quantity * price;
  const fee = gross * PAPER_COSTS[market].fee;
  const tax = side === "sell" ? gross * PAPER_COSTS[market].sellTax : 0;
  // 사면 (금액 + 수수료)만큼 나가고, 팔면 (금액 − 수수료 − 세금)만큼 들어온다
  const cashChange = fx ? (side === "buy" ? -(gross + fee + tax) : gross - fee - tax) * fx : null;
  return { market, gross, fee, tax, fx, cashChange };
}

/**
 * 주문을 넣는다. 성공하면 새 계좌, 실패하면 error 문장.
 * @returns {{ account?: object, error?: string }}
 */
export function placeOrder(account, { symbolId, side, quantity, price, usdKrw = null, nowIso = new Date().toISOString() }) {
  if (side !== "buy" && side !== "sell") return { error: "매수 또는 매도를 골라 주세요." };
  if (!Number.isInteger(quantity) || quantity <= 0) return { error: "수량은 1주 이상의 정수로 입력해 주세요." };
  if (!Number.isFinite(price) || price <= 0) return { error: "현재가를 불러오지 못해 주문할 수 없어요." };
  const order = quoteOrder({ symbolId, side, quantity, price, usdKrw });
  if (!(order.fx > 0)) return { error: "환율을 불러오지 못해 미국 종목은 주문할 수 없어요." };
  if (side === "buy" && account.cash + order.cashChange < -1e-6) return { error: "모의 계좌 잔액이 부족해요." };
  if (side === "sell") {
    const held = holdingQuantity(account, symbolId);
    if (quantity > held) return { error: `보유 수량(${held}주)보다 많이 팔 수 없어요.` };
  }
  const trade = { symbolId, side, quantity, price, fee: order.fee, tax: order.tax, fx: order.market === "KR" ? null : order.fx, at: nowIso };
  return { account: { ...account, cash: account.cash + order.cashChange, trades: [...account.trades, trade] } };
}

export function holdingQuantity(account, symbolId) {
  return account.trades.filter((t) => t.symbolId === symbolId).reduce((q, t) => q + (t.side === "buy" ? t.quantity : -t.quantity), 0);
}

/**
 * 계좌 평가: 보유 종목, 평가금액, 총자산, 수익률.
 * @param {Record<string, number>} prices 종목 ID → 현재가
 */
export function valuePaperAccount(account, prices, usdKrw) {
  const { holdings } = computeHoldings(paperRows(account));
  const valued = valuePortfolio(holdings, prices, usdKrw);
  // 현재가나 환율이 없어 평가하지 못한 종목은 원가(산 금액)로 넣어 총자산이 가짜로 줄어 보이지 않게 한다
  const unpriced = valued.rows.filter((r) => r.valueKrw === null);
  const unpricedCost = unpriced.reduce((s, r) => s + (r.costKrw ?? 0), 0);
  const equity = account.cash + valued.totalValue + unpricedCost;
  return {
    ...valued,
    cash: account.cash,
    equity,
    unpriced: unpriced.length,
    totalReturn: equity / account.startCash - 1,
  };
}
