// 모의 투자 계좌 저장 (이 브라우저). 계산은 shared/paper.js가 맡는다.
import { toMarketLocal } from "/shared/news-markers.js";
import { createPaperAccount } from "/shared/paper.js";

const KEY = "econova-paper";

export function loadPaperAccount() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (value && value.version === 1 && Array.isArray(value.trades) && Number.isFinite(value.cash)) return value;
  } catch {
    // 깨진 값이면 새 계좌로 시작한다
  }
  return createPaperAccount();
}

export function savePaperAccount(account) {
  try {
    localStorage.setItem(KEY, JSON.stringify(account));
  } catch {
    // 저장하지 못하면 이번 화면에서만 유지된다
  }
}

/** 한 종목의 모의 거래 (매매 복기용 모양) */
export function paperTradesFor(symbolId) {
  return loadPaperAccount()
    .trades.filter((t) => t.symbolId === symbolId)
    .map((t) => ({ date: toMarketLocal(t.at, symbolId.startsWith("KR.") ? "KR" : "US").date, type: t.side, quantity: t.quantity, price: t.price, source: "paper" }));
}
