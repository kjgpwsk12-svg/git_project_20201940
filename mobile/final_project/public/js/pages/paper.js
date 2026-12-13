// 모의 투자: 가상 원화 계좌로 현재가에 사고판다. 계좌는 이 브라우저(localStorage)에 저장한다.
import { formatPercent, formatPrice, toneOf } from "/shared/format.js";
import { PAPER_START_CASH, createPaperAccount, holdingQuantity, placeOrder, quoteOrder, valuePaperAccount } from "/shared/paper.js";
import { findCatalogEntry, parseSymbolId } from "/shared/symbols.js";
import { createStockPicker } from "../components/stock-picker.js";
import { api } from "../core/api.js";
import { $, el, fill } from "../core/dom.js";
import { loadPaperAccount, savePaperAccount } from "../core/paper-store.js";
import { everyVisible, fetchQuotes } from "../core/quotes.js";
import { initShell } from "../core/shell.js";
import { fetchedText, showMessage, showToast } from "../core/ui.js";

initShell();

let account = loadPaperAccount();
let prices = {};
let names = {};
let usdKrw = null;
let selectedQuote = null;

const krw = (v) => formatPrice(v, "KR");
const signedKrw = (v) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${krw(Math.abs(v))}`;
const marketOf = (id) => (id.startsWith("KR.") ? "KR" : "US");
const nameOf = (id) => names[id] ?? findCatalogEntry(parseSymbolId(id))?.name ?? parseSymbolId(id)?.code ?? id;
const qtyInput = $("order-qty");

const picker = createStockPicker($("order-picker"), {
  id: "order-stock",
  initialId: new URLSearchParams(location.search).get("id"),
  placeholder: "사고팔 종목 (예: 삼성전자, AAPL)",
  onChange: () => loadSelected(),
});

function symCell(id) {
  const symbol = parseSymbolId(id);
  return el(
    "a",
    { class: "sym", href: `/stock?id=${encodeURIComponent(id)}` },
    el("span", { class: `sym-logo ${symbol.market === "KR" ? "kr" : "us"}`, "aria-hidden": "true" }, nameOf(id).slice(0, 1)),
    el("span", {}, el("span", { class: "sym-name" }, nameOf(id)), el("span", { class: "sym-code" }, symbol.code)),
  );
}

// ----- 계좌 요약·보유·내역 -----

function render() {
  const v = valuePaperAccount(account, prices, usdKrw);
  $("sum-equity").textContent = krw(v.equity);
  $("sum-return").replaceChildren(el("span", { class: toneOf(v.totalReturn) }, `시작 대비 ${formatPercent(v.totalReturn * 100)}`));
  $("sum-cash").textContent = krw(account.cash);
  $("sum-start").textContent = v.unpriced ? `현재가를 못 불러온 ${v.unpriced}종목은 산 금액으로 계산` : `시작 금액 ${krw(account.startCash)}`;
  $("sum-profit").replaceChildren(el("span", { class: toneOf(v.totalProfit) }, signedKrw(v.totalProfit)));
  $("sum-rate").replaceChildren(v.totalRate === null ? "" : el("span", { class: toneOf(v.totalRate) }, formatPercent(v.totalRate)));
  $("sum-realized").replaceChildren(el("span", { class: toneOf(v.realizedKrw) }, signedKrw(v.realizedKrw)));
  $("sum-trades").textContent = `거래 ${account.trades.length}건`;

  fill(
    $("holdings"),
    v.rows.length
      ? v.rows.map((r) => {
          const market = marketOf(r.symbolId);
          return el(
            "tr",
            { onclick: (e) => e.target.closest("a") || selectStock(r.symbolId) },
            el("td", {}, symCell(r.symbolId)),
            el("td", { class: "right num" }, `${r.quantity}주`),
            el("td", { class: "right num hide-sm" }, formatPrice(r.avgPrice, market)),
            el("td", { class: "right num" }, r.price === null ? "—" : formatPrice(r.price, market)),
            el(
              "td",
              { class: `right num ${toneOf(r.profit ?? 0)}` },
              r.profit === null ? "—" : formatPrice(Math.abs(r.profit), market).replace(/^/, r.profit >= 0 ? "+" : "-"),
              r.profitRate === null ? null : el("small", { class: "paper-rate" }, formatPercent(r.profitRate)),
            ),
          );
        })
      : [el("tr", {}, el("td", { colspan: 5, class: "empty" }, "아직 보유한 종목이 없어요. 주문 칸에서 종목을 골라 사 보세요."))],
  );

  fill(
    $("history"),
    account.trades.length
      ? [...account.trades].reverse().map((t) => {
          const market = marketOf(t.symbolId);
          return el(
            "tr",
            {},
            el("td", { class: "num" }, new Date(t.at).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" })),
            el("td", {}, symCell(t.symbolId)),
            el("td", {}, el("span", { class: `tx-badge t-${t.side}` }, t.side === "buy" ? "매수" : "매도")),
            el("td", { class: "right num" }, `${t.quantity}주`),
            el("td", { class: "right num" }, formatPrice(t.price, market)),
            el("td", { class: "right num hide-sm muted" }, formatPrice(t.fee + t.tax, market)),
          );
        })
      : [el("tr", {}, el("td", { colspan: 6, class: "empty" }, "거래 내역이 없어요."))],
  );
  renderOrder();
}

// ----- 주문 -----

/** 보유 종목 줄을 누르면 그 종목을 주문 칸에 고르고, 수량을 보유 전량으로 채운다 */
function selectStock(id) {
  picker.set(id);
  qtyInput.value = String(holdingQuantity(account, id));
  document.querySelector(".paper-order").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function loadSelected() {
  const id = picker.value();
  selectedQuote = null;
  renderOrder();
  if (!id) return;
  try {
    const r = (await fetchQuotes([id]))[id];
    if (picker.value() !== id) return;
    selectedQuote = r?.quote ? { id, ...r.quote, fetchedAt: r.fetchedAt, stale: r.stale } : null;
    if (r?.quote) {
      prices[id] = r.quote.price;
      names[id] = r.quote.name;
    }
  } catch (error) {
    showMessage($("order-message"), error.message);
  }
  renderOrder();
}

function orderQuantity() {
  const raw = qtyInput.value.replaceAll(",", "").trim();
  return /^\d+$/.test(raw) ? Number(raw) : NaN;
}

function maxBuyable() {
  if (!selectedQuote) return 0;
  const one = quoteOrder({ symbolId: selectedQuote.id, side: "buy", quantity: 1, price: selectedQuote.price, usdKrw });
  return one.cashChange ? Math.max(0, Math.floor(account.cash / -one.cashChange)) : 0;
}

function renderOrder() {
  const id = picker.value();
  const q = selectedQuote;
  const held = id ? holdingQuantity(account, id) : 0;
  $("buy-btn").disabled = !q;
  $("sell-btn").disabled = !q || held === 0;
  $("qty-max").disabled = !q;
  if (!id) {
    fill($("order-quote"), el("p", { class: "muted sm" }, "종목을 고르면 현재가가 나와요."));
    $("order-hint").textContent = "";
    $("order-estimate").textContent = "";
    return;
  }
  if (!q) {
    fill($("order-quote"), el("p", { class: "muted sm" }, "현재가를 불러오는 중…"));
    return;
  }
  const market = marketOf(id);
  fill(
    $("order-quote"),
    el("strong", { class: "num paper-price" }, formatPrice(q.price, market)),
    el("span", { class: `num ${toneOf(q.changePercent)}` }, ` ${formatPercent(q.changePercent)}`),
    el("small", { class: "muted" }, " · ", fetchedText(q)),
  );
  $("order-hint").textContent = `살 수 있는 최대 ${maxBuyable().toLocaleString("ko-KR")}주 · 보유 ${held}주${market === "US" && usdKrw ? ` · 환율 ${usdKrw.toLocaleString("ko-KR")}원` : ""}`;
  const qty = orderQuantity();
  if (!Number.isFinite(qty) || qty <= 0) {
    $("order-estimate").textContent = "";
    return;
  }
  const buy = quoteOrder({ symbolId: id, side: "buy", quantity: qty, price: q.price, usdKrw });
  const sell = quoteOrder({ symbolId: id, side: "sell", quantity: qty, price: q.price, usdKrw });
  $("order-estimate").textContent =
    buy.cashChange === null ? "환율을 불러오지 못해 금액을 계산할 수 없어요." : `매수하면 ${krw(-buy.cashChange)} 나가고, 매도하면 ${krw(sell.cashChange)} 들어와요.`;
}

$("order-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const side = e.submitter?.dataset.side;
  const id = picker.value();
  if (!side || !id || !selectedQuote) return;
  const result = placeOrder(account, { symbolId: id, side, quantity: orderQuantity(), price: selectedQuote.price, usdKrw });
  if (result.error) {
    showMessage($("order-message"), result.error);
    return;
  }
  $("order-message").hidden = true;
  account = result.account;
  savePaperAccount(account);
  showToast(`${nameOf(id)} ${orderQuantity()}주 ${side === "buy" ? "매수" : "매도"} 완료`);
  render();
});
qtyInput.addEventListener("input", renderOrder);
// 수량 칸에서 Enter를 누르면 첫 버튼(매수)으로 주문되지 않게 막는다. 매수·매도는 버튼으로만
qtyInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") e.preventDefault();
});
$("qty-max").addEventListener("click", () => {
  const id = picker.value();
  const held = id ? holdingQuantity(account, id) : 0;
  // 보유 중이면 "최대"는 매도용 전량, 아니면 살 수 있는 최대 수량
  qtyInput.value = String(held > 0 ? held : maxBuyable());
  renderOrder();
});
$("reset-btn").addEventListener("click", () => {
  if (!confirm(`모의 계좌를 초기화할까요? 거래 내역이 모두 지워지고 현금이 ${krw(PAPER_START_CASH)}으로 돌아가요.`)) return;
  account = createPaperAccount();
  savePaperAccount(account);
  showToast("모의 계좌를 초기화했어요");
  render();
});
window.addEventListener("storage", (e) => {
  if (e.key === "econova-paper") {
    account = loadPaperAccount();
    render();
  }
});

// ----- 시세 -----

async function refreshPrices() {
  const ids = [...new Set([...account.trades.map((t) => t.symbolId), picker.value()].filter(Boolean))].slice(0, 60);
  const [quotes, indicators, indices] = await Promise.all([
    fetchQuotes(ids).catch(() => ({})),
    usdKrw ? null : api("/api/indicators").catch(() => null),
    usdKrw ? null : api("/api/indices").catch(() => null),
  ]);
  for (const [id, r] of Object.entries(quotes)) {
    if (!r.quote) continue;
    prices[id] = r.quote.price;
    names[id] = r.quote.name;
    if (id === picker.value()) selectedQuote = { id, ...r.quote, fetchedAt: r.fetchedAt, stale: r.stale };
  }
  usdKrw ??= indicators?.value?.find((i) => i.id === "USDKRW" && !i.error)?.value ?? indices?.value?.find((i) => i.id === "USDKRW")?.value ?? null;
  const any = Object.values(quotes).find((r) => r.fetchedAt);
  $("price-time").replaceChildren(any ? fetchedText(any) : "");
  render();
}

render();
refreshPrices();
everyVisible(60_000, refreshPrices);
