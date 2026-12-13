// 종목 상세: 시세 배너, 요약 카드, 가격 차트와 뉴스 연결, 종목 정보, 같은 시장 종목, 종목 토론
// 차트의 날짜(또는 큰 움직임 목록)를 고르면 그날 영향을 준 뉴스를 보여준다.
import { renderStockNews } from "../components/ai-insights.js";
import {
  formatDateLabel,
  formatKoreanDateTime,
  formatPercent,
  formatPrice,
  formatVolume,
  toneOf,
} from "/shared/format.js";
import { BANDS, QUANTILES, backtestForecast, probabilisticForecast } from "/shared/forecast.js";
import { PATTERNS, analyzeTrend, linkTrendForecast } from "/shared/trendlines.js";
import { ALERT_TYPES, describeAlert, validateAlert } from "/shared/alerts.js";
import { mergeQuote, sameCandles } from "/shared/live.js";
import { marketStatus } from "/shared/market-hours.js";
import { assignNewsToTradingDays, buildNewsMarkers, changePercents, toMarketLocal } from "/shared/news-markers.js";
import { seoulDate } from "/shared/portfolio.js";
import { reviewTrades } from "/shared/trade-review.js";
import { CATALOG, findCatalogEntry, parseSymbolId, symbolId } from "/shared/symbols.js";
import { buildSignals, tallySignals } from "/shared/signals.js";
import { annualVolatility, beta, bollinger, correlation, macd, maxDrawdown, normalizeToHundred, pairedReturns, rsi, sma, volumeProfile, volumeSpikes } from "/shared/technical.js";
import { COMPARE_COLORS, createCompareChart } from "../components/compare-chart.js";
import { MA_COLORS, createPriceChart } from "../components/price-chart.js";
import { createStockPicker } from "../components/stock-picker.js";
import { api } from "../core/api.js";
import { addAlert, getAlerts, onAlertsChange, removeAlert, updateAlert } from "../core/alerts.js";
import { getSupabase, getUser } from "../core/auth.js";
import { $, el, fill, icon } from "../core/dom.js";
import { paperTradesFor } from "../core/paper-store.js";
import { everyVisible, fetchQuotes } from "../core/quotes.js";
import { initShell } from "../core/shell.js";
import { changeText, fetchedText, marketBadge, showMessage, showToast, toggleWithToast } from "../core/ui.js";
import { initWatchlist, isWatched, onWatchlistChange, toggleWatchlist } from "../core/watchlist.js";

initShell();

// 화면 시작(main)은 파일 맨 끝에서 부른다: 모든 상수·변수가 준비된 뒤에 실행되도록
const TONE_LABEL = { up: "상승 쪽", down: "하락 쪽", warn: "주의", neutral: "중립" };
const MAX_COMPARE = 4; // 기준 종목 외에 더할 수 있는 비교 종목 수
const LIVE_MS = 60_000; // 현재가 갱신 주기
const CANDLE_REFRESH_MS = 5 * 60_000; // 일봉 전체 다시 받기 주기
const REVIEW_SOURCE = { real: "실제", paper: "모의" };
let benchmarkCache = null; // 시장 지수 일봉 (5분 재사용)
let riskSeq = 0; // 위험도 계산 순번 (늦게 온 예전 결과 무시)

const stockHref = (id) => `/stock?id=${encodeURIComponent(id)}`;
let thumbIndex = 0; // 뉴스 썸네일 색 순환

async function main(symbol) {
  const id = symbolId(symbol);
  let data;
  try {
    data = await api(`/api/stocks/${encodeURIComponent(id)}`);
  } catch (error) {
    showMessage($("stock-error"), error.message);
    return;
  }

  const { quote, candles, news, newsUnavailable, status } = data;
  const q = quote.value;
  let latestQuote = q;
  const live = createLive();
  const entry = findCatalogEntry(symbol);
  document.title = `${q.name} · ECONOVA`;
  $("stock").hidden = false;

  // 배너
  const logo = $("quote-logo");
  logo.textContent = q.name.slice(0, 1);
  logo.classList.add(symbol.market === "KR" ? "kr" : "us");
  $("quote-id").replaceChildren(
    ...[
      marketBadge(symbol.market),
      el("span", {}, symbol.code),
      symbol.market === "US" ? el("span", {}, `· ${symbol.exchange}`) : entry?.board && el("span", {}, `· ${entry.board === "KOSDAQ" ? "코스닥" : "코스피"}`),
    ].filter(Boolean),
  );
  $("quote-name").textContent = q.name;
  $("quote-price").textContent = formatPrice(q.price, symbol.market);
  $("quote-change").replaceChildren(changeText(q.change, q.changePercent, symbol.market));
  $("quote-time").replaceChildren(fetchedText(quote));
  initWatchToggle(id, q.name);
  initAlerts(id, symbol.market, () => latestQuote.price);
  $("paper-link").href = `/paper?id=${encodeURIComponent(id)}`;

  renderStats(symbol.market, q, candles.value);
  renderInfo(symbol, entry, candles.value, status);
  live.on(() => {
    renderStats(symbol.market, latestQuote, candles.value);
    renderInfo(symbol, entry, candles.value, status);
  });
  loadPeers(symbol, entry, id);
  loadTalk(id);
  // AI 종목 뉴스 요약 (Gemini 키가 있을 때만 보인다)
  renderStockNews($("stock-ai"), id, q.name);

  $("stock-source").textContent =
    `시세: ${status.marketLabel}` +
    (status.newsLabel[symbol.market] ? ` · 뉴스: ${status.newsLabel[symbol.market]}` : "") +
    " · 장 마감 이후 기사는 다음 거래일에 배정됩니다. 뉴스와 주가의 인과관계를 뜻하지 않습니다.";

  if (candles.value.length < 2) {
    $("chart").replaceWith(el("p", { class: "empty" }, "차트를 그릴 일봉 데이터가 부족해요."));
    return;
  }
  const chart = initInsight(symbol.market, candles.value, news, newsUnavailable, live);
  renderSignals(candles.value);
  loadRisk(symbol, entry, candles.value);
  const renderCompare = initCompare(id, q.name, candles.value);
  initReview(id, symbol.market, candles.value, chart, live);
  live.on(() => {
    renderSignals(candles.value);
    loadRisk(symbol, entry, candles.value);
    renderCompare();
  });
  startLive(id, symbol, candles.value, live, (next) => (latestQuote = next), status);
}

// ----- 실시간 갱신 -----

/** 일봉이 바뀌면 부를 함수들 */
function createLive() {
  const listeners = [];
  const finals = [];
  // 한 곳에서 오류가 나도 나머지 화면은 갱신되도록 하나씩 감싼다. 차트 다시 그리기는 지표 계산이 끝난 뒤(finally)에 한다
  const run = (fn) => {
    try {
      fn();
    } catch (error) {
      console.error("실시간 갱신 중 오류", error);
    }
  };
  return {
    on: (fn) => listeners.push(fn),
    finally: (fn) => finals.push(fn),
    emit: () => {
      listeners.forEach(run);
      finals.forEach(run);
    },
  };
}

/**
 * 탭이 보이는 동안 1분마다 현재가를 받아 배너와 오늘 일봉을 고치고, 5분마다 일봉 전체를 다시 받는다.
 * 일봉이 바뀌면 같은 배열 안에서 바꾼 뒤 차트·추세선·예측선·지표·신호를 다시 계산한다.
 */
function startLive(id, symbol, candles, live, onQuote, sourceStatus) {
  const status = $("live-status");
  let candlesAt = Date.now();
  let lastTick = Date.now();
  const time = () => new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  // 서버가 시세를 1시간 단위로 받는 공급자(Yahoo Finance)면 그렇게 알린다
  const hourly = sourceStatus?.marketLabel === "Yahoo Finance";
  const open = () => marketStatus(symbol.market).state === "open";
  const describe = () =>
    hourly
      ? open()
        ? "● 장중 · 시세는 1시간마다 갱신 (Yahoo Finance)"
        : "장 마감 · 시세는 1시간마다 갱신"
      : open()
        ? "● 실시간 갱신 중 (1분마다)"
        : "장 마감 · 1분마다 확인";
  status.textContent = describe();

  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    lastTick = Date.now();
    try {
      const r = (await fetchQuotes([id]))[id];
      let base = candles;
      if (Date.now() - candlesAt >= CANDLE_REFRESH_MS) {
        candlesAt = Date.now();
        const fresh = (await api(`/api/stocks/${encodeURIComponent(id)}/candles`)).value;
        // 서버 일봉에 아직 오늘 봉이 없으면, 현재가로 만들어 둔 오늘 봉을 이어 붙여 사라지지 않게 한다
        if (fresh.length >= 2) base = fresh.at(-1).date < candles.at(-1).date ? [...fresh, candles.at(-1)] : fresh;
      }
      if (r?.quote) {
        const q = r.quote;
        onQuote(q);
        $("quote-price").textContent = formatPrice(q.price, symbol.market);
        $("quote-change").replaceChildren(changeText(q.change, q.changePercent, symbol.market));
        $("quote-time").replaceChildren(fetchedText(r));
        const today = toMarketLocal(new Date().toISOString(), symbol.market).date;
        // 시세 갱신에 실패해 예전 값(stale)이 오면 오늘 봉을 만들지 않는다
        if (!r.stale) base = mergeQuote(base, q, today, marketStatus(symbol.market).state === "open") ?? base;
      }
      if (!sameCandles(base, candles)) {
        candles.splice(0, candles.length, ...base);
        live.emit();
      }
      status.textContent = `${describe()} · 마지막 확인 ${time()}`;
    } catch {
      status.textContent = "갱신하지 못했어요 · 1분 뒤 다시 시도해요";
    } finally {
      busy = false;
    }
  };
  everyVisible(LIVE_MS, tick);
  // 다른 탭에 있다가 돌아오면 바로 한 번 확인한다
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lastTick > LIVE_MS) tick();
  });
}

// ----- 알림 설정 -----

function initAlerts(id, market, currentPrice) {
  const button = $("alert-open");
  const dialog = $("alert-dialog");
  const typeSelect = $("alert-type");
  const valueInput = $("alert-value");
  const fmt = (p) => formatPrice(p, market);
  const round = (p) => (market === "KR" ? Math.round(p / 10) * 10 : Math.round(p * 100) / 100);
  const mine = () => getAlerts().filter((a) => a.symbolId === id);

  typeSelect.replaceChildren(...Object.entries(ALERT_TYPES).map(([value, def]) => el("option", { value }, def.label)));

  const drawButton = () => {
    const n = mine().filter((a) => a.enabled).length;
    button.replaceChildren(icon("bell", 15), n ? `알림 ${n}개` : "알림 설정");
  };

  const syncValue = () => {
    const type = typeSelect.value;
    const def = ALERT_TYPES[type];
    const price = currentPrice();
    $("alert-value-field").hidden = !def.unit;
    $("alert-value-label").textContent =
      def.unit === "price" ? `가격 (${market === "KR" ? "원" : "달러"})` : def.unit === "percent" ? "변동률 (%)" : type.startsWith("rsi") ? "RSI (0~100)" : "평소 거래량의 몇 배";
    valueInput.value = type === "price-above" ? round(price * 1.05) : type === "price-below" ? round(price * 0.95) : (def.defaultValue ?? "");
    $("alert-value-hint").textContent = def.unit === "price" ? `현재가 ${fmt(price)}` : "";
  };

  const drawList = () => {
    const list = mine();
    fill(
      $("alert-list"),
      list.length
        ? list.map((a) =>
            el(
              "li",
              { class: a.enabled ? "" : "off" },
              el(
                "span",
                {},
                el("strong", {}, describeAlert(a, fmt)),
                el(
                  "small",
                  {},
                  a.enabled
                    ? a.repeat
                      ? "켜짐 · 조건마다"
                      : "켜짐 · 한 번"
                    : a.lastFiredAt
                      ? `울림 ${new Date(a.lastFiredAt).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" })}`
                      : "꺼짐",
                ),
              ),
              el("button", { class: "btn ghost sm", type: "button", onclick: () => updateAlert(a.id, { enabled: !a.enabled }) }, a.enabled ? "끄기" : "다시 켜기"),
              el("button", { class: "icon-btn", type: "button", "aria-label": `${describeAlert(a, fmt)} 알림 삭제`, onclick: () => removeAlert(a.id) }, icon("trash", 15)),
            ),
          )
        : [el("li", { class: "empty" }, "아직 걸어 둔 알림이 없어요.")],
    );
    $("notify-permission").hidden = !("Notification" in window) || Notification.permission !== "default";
  };

  typeSelect.addEventListener("change", syncValue);
  button.addEventListener("click", () => {
    $("alert-message").hidden = true;
    syncValue();
    drawList();
    dialog.showModal();
    typeSelect.focus(); // 첫 칸이 알림 "끄기" 버튼이 되지 않게
  });
  $("alert-close").addEventListener("click", () => dialog.close());
  $("notify-permission").addEventListener("click", () => Promise.resolve(Notification.requestPermission()).then(drawList));
  $("alert-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const type = typeSelect.value;
    const def = ALERT_TYPES[type];
    const value = def.unit ? Number(valueInput.value.replaceAll(",", "").trim()) : null;
    const error = validateAlert({ type, value });
    if (error) {
      showMessage($("alert-message"), error);
      valueInput.focus();
      return;
    }
    if (!addAlert({ symbolId: id, type, value, repeat: $("alert-repeat").checked })) {
      showMessage($("alert-message"), "이미 같은 알림이 켜져 있어요.");
      return;
    }
    $("alert-message").hidden = true;
    showToast(`알림을 걸었어요: ${describeAlert({ type, value }, fmt)}`);
  });
  onAlertsChange(() => {
    drawButton();
    if (dialog.open) drawList();
  });
  drawButton();
}

// ----- 매매 복기 -----

async function initReview(id, market, candles, chart, live) {
  const panel = $("review-panel");
  let source = "all";
  let real = [];
  try {
    const client = await getSupabase();
    const user = client ? await getUser() : null;
    if (user) {
      const { data } = await client
        .from("transactions")
        .select("type, traded_at, quantity, price")
        .eq("symbol_id", id)
        .in("type", ["buy", "sell"])
        .order("traded_at");
      // 포트폴리오는 입력한 거래일을 서울 자정으로 저장하므로, 미국 종목도 서울 날짜가 곧 입력한 날짜다
      real = (data ?? []).map((t) => ({ date: seoulDate(t.traded_at), type: t.type, quantity: Number(t.quantity), price: Number(t.price), source: "real" }));
    }
  } catch {
    // 로그인 정보를 못 불러오면 모의 거래만 복기한다
  }

  const buttons = [...document.querySelectorAll("#review-source button")];
  const fmt = (p) => formatPrice(p, market);
  const ret = (v) => (v === null ? el("td", { class: "num right muted" }, "—") : el("td", { class: `num right ${toneOf(v)}` }, formatPercent(v * 100)));
  const context = (t) =>
    [t.rsi !== null && `RSI ${t.rsi.toFixed(0)}`, t.vsMa20 !== null && `20일선 ${formatPercent(t.vsMa20 * 100)}`, t.rangePosition !== null && `60일 범위 ${Math.round(t.rangePosition * 100)}% 높이`]
      .filter(Boolean)
      .join(" · ");

  const render = () => {
    const paper = paperTradesFor(id);
    const sources = { all: [...real, ...paper], real, paper };
    panel.hidden = sources.all.length === 0;
    if (panel.hidden) {
      chart.setTrades([]);
      return;
    }
    for (const b of buttons) b.disabled = sources[b.dataset.source].length === 0;
    if (!sources[source].length) source = "all";
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.source === source)));

    const { trades, summary } = reviewTrades(candles, sources[source]);
    chart.setTrades(trades.map((t) => ({ date: t.candleDate, type: t.type })));
    const skipped = sources[source].length - trades.length;

    fill(
      $("review-body"),
      summary
        ? el(
            "ul",
            { class: "port-notes review-notes" },
            el("li", { class: "port-note" }, `매수 ${summary.buys}건 · 매도 ${summary.sells}건을 차트와 맞춰 봤어요. 가격 차트의 `, el("b", { class: "trade-buy" }, "매수"), "·", el("b", { class: "trade-sell" }, "매도"), " 표시가 그 날이에요."),
            summary.notes.map((n) => el("li", { class: `port-note ${n.tone}` }, n.text)),
          )
        : el("p", { class: "trend-hint" }, "차트 기간 안에 복기할 매수·매도가 없어요."),
      trades.length > 0 &&
        el(
          "div",
          { class: "table-wrap" },
          el(
            "table",
            { class: "table review-table" },
            el(
              "thead",
              {},
              el(
                "tr",
                {},
                el("th", { scope: "col" }, "거래일"),
                el("th", { scope: "col" }, "구분"),
                el("th", { scope: "col", class: "right" }, "가격"),
                el("th", { scope: "col", class: "hide-sm" }, "그때 상황"),
                el("th", { scope: "col", class: "right" }, "5일 뒤"),
                el("th", { scope: "col", class: "right" }, "20일 뒤"),
                el("th", { scope: "col", class: "right" }, "지금"),
              ),
            ),
            el(
              "tbody",
              {},
              [...trades].reverse().map((t) =>
                el(
                  "tr",
                  {},
                  el("td", { class: "num" }, t.candleDate.slice(2).replaceAll("-", ".")),
                  el("td", {}, el("span", { class: `tx-badge t-${t.type}` }, t.type === "buy" ? "매수" : "매도"), el("small", { class: "muted review-src" }, REVIEW_SOURCE[t.source] ?? "")),
                  el("td", { class: "num right" }, fmt(t.price)),
                  el("td", { class: "hide-sm review-context" }, context(t), t.tags.length ? el("span", { class: "review-tags" }, t.tags.map((tag) => el("span", { class: "review-tag" }, tag))) : null),
                  ret(t.after[5]),
                  ret(t.after[20]),
                  ret(t.now),
                ),
              ),
            ),
          ),
        ),
      el(
        "p",
        { class: "forecast-disclaimer" },
        `수익률은 거래 가격 대비 그 뒤 종가예요(매도는 판 뒤 주가가 얼마나 더 움직였는지). ${skipped > 0 ? `차트 기간 밖의 거래 ${skipped}건은 빠졌어요. ` : ""}실제 거래는 포트폴리오, 모의 거래는 모의 투자 기록에서 가져와요.`,
      ),
    );
  };

  buttons.forEach((b) =>
    b.addEventListener("click", () => {
      source = b.dataset.source;
      render();
    }),
  );
  live.on(render);
  window.addEventListener("storage", (e) => e.key === "econova-paper" && render());
  render();
}

async function initWatchToggle(id, name) {
  const button = $("watch-toggle");
  const render = () => {
    const on = isWatched(id);
    button.setAttribute("aria-pressed", String(on));
    button.replaceChildren(icon("star", 15), on ? "관심 종목" : "관심 종목 추가");
    button.setAttribute("aria-label", on ? `${name} 관심 종목에서 삭제` : `${name} 관심 종목에 추가`);
  };
  button.addEventListener("click", () => toggleWithToast(toggleWatchlist, id, name, isWatched).catch((e) => showMessage($("stock-error"), e.message)));
  button.disabled = true;
  render();
  await initWatchlist().catch(() => {});
  button.disabled = false;
  onWatchlistChange(render);
  render();
}

// ----- 요약 카드 -----

function renderStats(market, q, candles) {
  const last = candles.at(-1);
  const avgVolume = candles.slice(-20).reduce((s, c) => s + c.volume, 0) / Math.max(1, Math.min(20, candles.length));
  const stat = (label, value, cls = "") =>
    el("div", { class: "panel kpi" }, el("dt", { class: "kpi-label" }, label), el("dd", { class: `kpi-value ${cls}` }, value));
  $("stats").replaceChildren(
    stat("시가", last ? formatPrice(last.open, market) : "—"),
    stat("고가", last ? formatPrice(last.high, market) : "—", "up"),
    stat("저가", last ? formatPrice(last.low, market) : "—", "down"),
    stat(`${candles.length}일 최고가`, candles.length ? formatPrice(Math.max(...candles.map((c) => c.high)), market) : "—"),
    // 거래량 지표는 뒤쪽에 묶는다
    stat("거래량", formatVolume(q.volume)),
    stat("20일 평균 거래량", candles.length ? formatVolume(Math.round(avgVolume)) : "—"),
  );
}

// ----- 종목 정보 -----

function renderInfo(symbol, entry, candles, status) {
  const low = candles.length ? Math.min(...candles.map((c) => c.low)) : null;
  const first = candles[0];
  const last = candles.at(-1);
  const periodChange = first && last ? ((last.close - first.close) / first.close) * 100 : null;
  const rows = [
    ["시장", symbol.market === "KR" ? (entry?.board === "KOSDAQ" ? "국내 · 코스닥" : "국내 · 코스피") : `미국 · ${{ NAS: "나스닥", NYS: "뉴욕", AMS: "NYSE 아메리칸" }[symbol.exchange]}`],
    ["종목 코드", symbol.code],
    ["거래 통화", symbol.market === "KR" ? "원 (KRW)" : "달러 (USD)"],
    ["기간 최저", low === null ? "—" : formatPrice(low, symbol.market)],
    ["기간 수익률", periodChange === null ? "—" : el("span", { class: toneOf(periodChange) }, formatPercent(periodChange))],
    ["시세 출처", status.marketLabel],
  ];
  $("info").replaceChildren(...rows.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]));
}

// ----- 같은 시장 종목 -----

async function loadPeers(symbol, entry, id) {
  const list = $("peers");
  const peers = CATALOG.filter((e) =>
    symbol.market === "US" ? e.symbol.market === "US" : e.symbol.market === "KR" && e.board === (entry?.board ?? "KOSPI"),
  )
    .map((e) => symbolId(e.symbol))
    .filter((x) => x !== id)
    .slice(0, 6);
  const tab = symbol.market === "US" ? "US" : entry?.board ?? "KOSPI";
  $("peers-more").href = `/stocks?tab=${tab}`;
  if (peers.length === 0) {
    list.replaceChildren(el("li", { class: "empty" }, "비교할 종목이 없어요."));
    return;
  }
  let quotes = {};
  try {
    quotes = await fetchQuotes(peers);
  } catch {
    // 시세 없이 이름만 보여준다
  }
  list.replaceChildren(
    ...peers.map((pid) => {
      const p = parseSymbolId(pid);
      const pq = quotes[pid]?.quote;
      const name = pq?.name ?? findCatalogEntry(p)?.name ?? p.code;
      return el(
        "li",
        {},
        el(
          "a",
          { href: stockHref(pid) },
          el("span", { class: `sym-logo ${p.market === "KR" ? "kr" : "us"}`, "aria-hidden": "true" }, name.slice(0, 1)),
          el("span", { class: "rank-name" }, name, el("small", {}, p.code)),
          el("span", { class: "price" }, pq ? formatPrice(pq.price, p.market) : "—", pq && el("small", { class: toneOf(pq.changePercent) }, formatPercent(pq.changePercent))),
        ),
      );
    }),
  );
}

// ----- 종목 토론 (DB) -----

async function loadTalk(id) {
  $("talk-write").href = `/write?stock=${encodeURIComponent(id)}`;
  const list = $("talk");
  const client = await getSupabase();
  if (!client) {
    list.replaceChildren(el("li", { class: "empty" }, "로그인 기능(DB)이 설정되지 않았어요."));
    return;
  }
  const { data, error } = await client
    .from("posts")
    .select("id, title, body, comment_count")
    .eq("stock_symbol", id)
    .neq("board", "sns")
    .order("created_at", { ascending: false })
    .limit(5);
  if (error || !data?.length) {
    list.replaceChildren(el("li", { class: "empty" }, error ? "게시글을 불러오지 못했어요." : "아직 이 종목에 대한 글이 없어요."));
    return;
  }
  list.replaceChildren(
    ...data.map((p) => el("li", {}, el("a", { class: "title", href: `/post?id=${p.id}` }, p.title), el("span", { class: "count" }, icon("board", 13), String(p.comment_count)))),
  );
}

// ----- 차트와 뉴스 -----

const HORIZON_LABEL = { 5: "1주", 20: "1개월", 60: "3개월" };
const QUANTILE_LABEL = { 5: "하위 5%", 10: "하위 10%", 25: "하위 25%", 50: "중앙 (50%)", 75: "상위 25%", 90: "상위 10%", 95: "상위 5%" };
const pct = (ratio, digits = 0) => `${(ratio * 100).toFixed(digits)}%`;
/** 하루 변동성 → 연 변동성(252거래일) */
const annualized = (daily) => daily * Math.sqrt(252);

/** 예측선과 추세선이 서로의 상태를 알도록 잇는다: 켜진 예측 결과와 바뀌었을 때 부를 함수 */
function createAnalysisState() {
  const listeners = [];
  return {
    forecast: null,
    onChange: (fn) => listeners.push(fn),
    set(forecast) {
      this.forecast = forecast;
      listeners.forEach((fn) => fn());
    },
  };
}

const BIAS_LABEL = { up: "상승 쪽", down: "하락 쪽", neutral: "방향 중립" };
const SCENARIO_LABEL = { above: "저항선 돌파", inside: "선 사이 유지", below: "지지선 이탈" };

/** 추세선 버튼과 패널: 저항선·지지선·중심 추세선과 형성(패턴), 예측선을 켜면 둘을 이어 본 돌파·이탈 확률 */
function initTrend(chart, candles, market, analysis, live) {
  const button = $("trend-toggle");
  const panel = $("trend-panel");
  const body = $("trend-body");
  if (!analyzeTrend(candles)) {
    button.disabled = true;
    button.title = "추세선을 그리려면 고점·저점이 두 번 이상 나타난 30거래일 이상의 시세가 필요해요.";
    return;
  }
  let period = "auto";
  const cache = new Map();
  const trendFor = (future) => {
    const key = `${period}:${future}`;
    if (!cache.has(key)) cache.set(key, analyzeTrend(candles, { period, future }));
    return cache.get(key);
  };

  // 기간을 바꿨는데 차트에 선의 시작이 안 보이면, 선 전체가 보이는 가장 짧은 표시 범위로 넓힌다
  const RANGE_STEPS = [["1M", 22], ["3M", 66], ["6M", 132], ["ALL", Infinity]];
  const showWholeTrend = () => {
    const trend = trendFor(20);
    if (!trend) return;
    const current = document.querySelector("[data-range][aria-pressed='true']")?.dataset.range;
    const shown = RANGE_STEPS.find(([r]) => r === current)?.[1] ?? 0;
    if (shown >= trend.lookback) return;
    const [range] = RANGE_STEPS.find(([, bars]) => bars >= trend.lookback);
    document.querySelector(`[data-range="${range}"]`)?.click();
  };

  // 시세가 모자란 기간은 고를 수 없게 한다 (자동은 위에서 확인)
  const periodButtons = [...document.querySelectorAll("#trend-period button")];
  for (const b of periodButtons) {
    if (b.dataset.period !== "auto" && candles.length < Number(b.dataset.period)) {
      b.disabled = true;
      b.title = `시세가 ${candles.length}거래일뿐이라 ${b.dataset.period}거래일 기간은 볼 수 없어요.`;
    }
    b.addEventListener("click", () => {
      periodButtons.forEach((other) => other.setAttribute("aria-pressed", String(other === b)));
      period = b.dataset.period === "auto" ? "auto" : Number(b.dataset.period);
      render();
      showWholeTrend();
    });
  }

  const render = () => {
    if (button.getAttribute("aria-pressed") !== "true") return;
    const forecast = analysis.forecast;
    // 예측선이 켜져 있으면 같은 기간만큼, 아니면 한 달(20거래일)만큼 미래로 늘린다
    const trend = trendFor(forecast ? forecast.horizon : 20);
    chart.setTrend(trend);
    if (!trend) {
      fill(body, el("p", { class: "trend-hint" }, "이 기간에는 저항선과 지지선이 엇갈리거나 고점·저점이 부족해서 추세선을 그릴 수 없어요. 다른 기간을 골라 보세요."));
      return;
    }
    const info = PATTERNS[trend.pattern];
    const at = (key) => trend[key][trend.split];
    const fact = (term, value) => el("div", {}, el("dt", {}, term), el("dd", {}, value));
    const strength = trend.strength >= 0.6 ? "뚜렷함" : trend.strength >= 0.3 ? "보통" : "약함";
    const position =
      trend.breakout === "above"
        ? "저항선 위 (돌파)"
        : trend.breakout === "below"
          ? "지지선 아래 (이탈)"
          : `${pct(trend.position)} 높이 (${trend.position >= 0.66 ? "저항선 쪽" : trend.position <= 0.33 ? "지지선 쪽" : "가운데"})`;

    const head = el(
      "p",
      { class: "forecast-summary" },
      `최근 ${trend.lookback}거래일 형성`,
      trend.adjusted ? " (자동: 더 긴 기간에서는 선이 엇갈려 기간을 줄였어요)" : "",
      ": ",
      el("strong", {}, info.name),
      " ",
      el("span", { class: `trend-bias ${info.bias}` }, BIAS_LABEL[info.bias]),
      el("br"),
      info.text,
    );
    const facts = el(
      "dl",
      { class: "forecast-facts" },
      fact("저항선 (빨강) 현재", `${formatPrice(at("resistance"), market)} · 고점 ${trend.pivots.highs.length}개 중 ${trend.touches.resistance}번 닿음`),
      fact("지지선 (파랑) 현재", `${formatPrice(at("support"), market)} · 저점 ${trend.pivots.lows.length}개 중 ${trend.touches.support}번 닿음`),
      fact("선을 그은 기준", `${trend.dates[Math.min(trend.starts.resistance, trend.starts.support)]}부터 · 앞뒤 ${trend.pivotWindow}일 중 가장 높은(낮은) 날을 고점(저점)으로`),
      fact("현재가 위치 (지지 0% ~ 저항 100%)", position),
      fact("중심 추세선 기울기", `하루 ${formatPercent(trend.dailySlope * 100)} · 추세 ${strength} (R² ${trend.strength.toFixed(2)})`),
      trend.apexIn !== null && fact("두 선이 만나는 꼭짓점", `약 ${trend.apexIn}거래일 뒤`),
    );

    let link;
    if (forecast) {
      const l = linkTrendForecast(trend, forecast);
      const scenarios = { above: l.above, inside: l.inside, below: l.below };
      const top = Object.keys(scenarios).reduce((a, b) => (scenarios[b] > scenarios[a] ? b : a));
      const leaning = l.above > l.below * 1.2 ? "up" : l.below > l.above * 1.2 ? "down" : "neutral";
      const verdict =
        info.bias === "neutral"
          ? `형성 자체는 방향이 정해지지 않았고, 예측 확률은 ${leaning === "neutral" ? "돌파·이탈이 비슷해요" : `${BIAS_LABEL[leaning]}이 조금 더 높아요`}.`
          : leaning === info.bias
            ? `형성(${BIAS_LABEL[info.bias]})과 예측 확률이 같은 방향을 가리켜요.`
            : leaning === "neutral"
              ? `형성은 ${BIAS_LABEL[info.bias]}이지만 예측 확률로는 돌파·이탈이 비슷해요.`
              : `형성은 ${BIAS_LABEL[info.bias]}인데 예측 확률은 ${BIAS_LABEL[leaning]}이 더 높아요. 신호가 엇갈려요.`;
      link = el(
        "div",
        { class: "trend-link" },
        el("h3", { class: "moves-title" }, `추세선 × 예측선 (${forecast.horizon}거래일 뒤)`),
        el(
          "div",
          { class: "scenario-bar", role: "img", "aria-label": Object.entries(scenarios).map(([k, v]) => `${SCENARIO_LABEL[k]} ${pct(v)}`).join(", ") },
          Object.entries(scenarios).map(([k, v]) => el("span", { class: `scenario ${k}`, style: `flex-grow:${Math.max(v, 0.001)}` }, v >= 0.12 ? pct(v) : "")),
        ),
        el(
          "p",
          {},
          `그때 저항선 ${formatPrice(l.resistance, market)}, 지지선 ${formatPrice(l.support, market)}. 예측 분포로 보면 `,
          ...Object.entries(scenarios).flatMap(([k, v], i) => [i ? ", " : "", `${SCENARIO_LABEL[k]} `, el("strong", {}, pct(v))]),
          `. 가장 가능성 높은 흐름은 `,
          el("strong", {}, SCENARIO_LABEL[top]),
          `이고, 중앙 예측선은 두 선 사이 ${pct(l.medianPosition)} 높이에 있어요. ${verdict}`,
          l.pastApex ? " 예측 기간 안에 꼭짓점을 지나므로 수렴이 끝나고 방향이 정해질 시점이에요." : "",
        ),
      );
    } else {
      link = el("p", { class: "trend-hint" }, "예측선을 함께 켜면 추세선을 예측 기간까지 이어서 저항선 돌파·지지선 이탈 확률을 볼 수 있어요.");
    }

    fill(
      body,
      head,
      facts,
      link,
      el("p", { class: "trend-hint" }, "차트의 작은 점이 선을 긋는 데 쓴 고점·저점이에요. 진한 점은 선에 닿은 곳, 연한 점은 선에서 떨어진 곳이에요."),
      el("p", { class: "forecast-disclaimer" }, "고점·저점을 이은 선과 그 모양으로 본 기술적 해석이에요. 같은 형성이라도 결과는 자주 달라지며, 투자 판단의 근거가 아니에요."),
    );
  };

  analysis.onChange(render);
  live.on(() => {
    cache.clear();
    render();
  });
  button.addEventListener("click", () => {
    const on = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(on));
    panel.hidden = !on;
    if (on) render();
    else chart.setTrend(null);
  });
}

/** 예측선 버튼과 패널: 기간·확률 범위를 골라 비율별 예측선과 근거, 과거 검증 결과를 보여준다 */
function initForecast(chart, candles, market, analysis, live) {
  const button = $("forecast-toggle");
  const panel = $("forecast-note");
  if (!probabilisticForecast(candles, { horizon: 5 })) {
    button.disabled = true;
    button.title = "예측선을 그리려면 30거래일 이상의 시세가 필요해요.";
    return;
  }
  let horizon = 20;
  let band = "80";
  const cache = new Map(); // 기간별 계산 결과 (백테스트가 무거워서 한 번만 계산)
  const compute = (h) => {
    if (!cache.has(h)) cache.set(h, { result: probabilisticForecast(candles, { horizon: h }), test: backtestForecast(candles, { horizon: h }) });
    return cache.get(h);
  };

  const render = () => {
    const { result, test } = compute(horizon);
    const levels = band === "all" ? Object.keys(BANDS) : [band];
    const q = result.quantiles;
    chart.setForecast({
      dates: result.dates,
      center: q[50],
      bands: levels.map((level) => ({ level: Number(level), lower: q[BANDS[level][0]], upper: q[BANDS[level][1]] })),
    });

    const last = q[50][0];
    const end = (p) => q[p].at(-1);
    const change = (p) => ((end(p) - last) / last) * 100;
    const shown = band === "all" ? "90" : band;
    const [low, high] = BANDS[shown];
    const inBand = (p) => p >= low && p <= high;

    const summary = el(
      "p",
      { class: "forecast-summary" },
      el("span", { class: "legend-line", "aria-hidden": "true" }),
      `${result.dates.at(-1)}(${result.horizon}거래일 뒤) 중앙 예상 `,
      el("strong", { class: "num" }, formatPrice(end(50), market)),
      " (",
      el("span", { class: toneOf(change(50)) }, formatPercent(change(50))),
      `), ${shown}% 범위 `,
      el("strong", { class: "num" }, `${formatPrice(end(low), market)} ~ ${formatPrice(end(high), market)}`),
      ". 현재가보다 오를 확률 ",
      el("strong", {}, pct(result.upProbability)),
      ".",
    );

    const table = el(
      "table",
      { class: "forecast-table" },
      el("caption", { class: "sr-only" }, `${HORIZON_LABEL[horizon]} 뒤 비율별 예상 주가`),
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "비율"), el("th", { scope: "col" }, "예상 주가"), el("th", { scope: "col" }, "현재가 대비"))),
      el(
        "tbody",
        {},
        [...QUANTILES].reverse().map((p) =>
          el(
            "tr",
            { class: [inBand(p) && "in-band", p === 50 && "median"].filter(Boolean).join(" ") },
            el("th", { scope: "row" }, QUANTILE_LABEL[p]),
            el("td", { class: "num" }, formatPrice(end(p), market)),
            el("td", { class: `num ${toneOf(change(p))}` }, formatPercent(change(p))),
          ),
        ),
      ),
    );

    const fact = (term, value) => el("div", {}, el("dt", {}, term), el("dd", {}, value));
    const tail = result.kurtosis >= 3 ? "두꺼움 (급등락 잦음)" : result.kurtosis >= 1 ? "보통" : "얇음";
    const facts = el(
      "dl",
      { class: "forecast-facts" },
      fact("반영한 추세", `하루 ${formatPercent(result.dailyDrift * 100)} (신뢰도 ${pct(result.trendTrust)})`),
      fact("최근 변동성 / 평균", `연 ${pct(annualized(result.volatilityNow))} / ${pct(annualized(result.volatilityLong))}`),
      fact("급등락 꼬리", tail),
      test
        ? [
            fact(`과거 ${test.samples}번 시험: ${shown}% 범위 적중`, pct(test.coverage[shown])),
            fact("방향(오름·내림) 적중", test.directionHit === null ? "—" : pct(test.directionHit)),
            fact("평균 오차 (현재가 유지 시)", `${pct(test.error, 1)} (${pct(test.naiveError, 1)})`),
          ]
        : fact("과거 검증", "데이터가 부족해 생략"),
    );

    fill(
      $("forecast-body"),
      summary,
      el("div", { class: "forecast-grid" }, table, facts),
      el(
        "p",
        { class: "forecast-disclaimer" },
        `최근 ${result.lookback}거래일의 추세·변동성·급등락 빈도로 계산한 확률 범위예요. 과거 흐름에서 나온 통계적 참고선일 뿐 실제 주가를 예측하지 않으며, 투자 판단의 근거가 아니에요.`,
      ),
    );
    analysis.set(result);
  };

  const bindSeg = (id, key, apply) => {
    const buttons = [...document.querySelectorAll(`#${id} button`)];
    buttons.forEach((b) =>
      b.addEventListener("click", () => {
        buttons.forEach((other) => other.setAttribute("aria-pressed", String(other === b)));
        apply(b.dataset[key]);
        render();
      }),
    );
  };
  bindSeg("forecast-horizon", "horizon", (v) => (horizon = Number(v)));
  bindSeg("forecast-band", "band", (v) => (band = v));
  live.on(() => {
    cache.clear();
    if (button.getAttribute("aria-pressed") === "true") render();
  });

  button.addEventListener("click", () => {
    const on = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(on));
    panel.hidden = !on;
    if (on) render();
    else {
      chart.setForecast(null);
      analysis.set(null);
    }
  });
}

// ----- 보조 지표 -----

const INDICATOR_HELP = {
  ma: () => [
    ...Object.entries(MA_COLORS).map(([n, color]) => el("span", { class: "ma-key" }, el("i", { style: `background:${color}` }), `${n}일`)),
    " 짧은 선이 긴 선 위로 가면(골든크로스) 상승, 아래로 가면(데드크로스) 하락 신호로 봐요.",
  ],
  bollinger: () => "볼린저: 20일 평균 ± 표준편차 2배. 가격의 약 95%가 이 안에서 움직여요.",
  rsi: () => "RSI: 70 위는 과매수, 30 아래는 과매도.",
  macd: () => "MACD: 선이 시그널 위면 상승 힘, 아래면 하락 힘. 막대는 둘의 차이예요.",
  volume: () => "매물대: 거래가 많았던 가격대(점선)는 지지·저항 역할을 해요. 진한 거래량 막대는 평소의 2배 이상 거래된 날이에요.",
};

/** 보조 지표 버튼: 켠 지표만 계산해 차트에 그린다 */
function initIndicators(chart, candles, live) {
  let closes = candles.map((c) => c.close);
  const on = new Set();
  let cache = {};
  const once = (key, fn) => (cache[key] ??= fn());

  const render = () => {
    chart.setIndicators({
      ma: on.has("ma") ? once("ma", () => Object.fromEntries(Object.keys(MA_COLORS).map((n) => [n, sma(closes, Number(n))]))) : null,
      bollinger: on.has("bollinger") ? once("bollinger", () => bollinger(closes)) : null,
      rsi: on.has("rsi") ? once("rsi", () => rsi(closes)) : null,
      macd: on.has("macd") ? once("macd", () => macd(closes)) : null,
      profile: on.has("volume")
        ? once("profile", () =>
            volumeProfile(candles, 24)
              .map((zone) => ({ ...zone, price: (zone.low + zone.high) / 2 }))
              .sort((a, b) => b.volume - a.volume)
              .slice(0, 3)
              .map((zone, i) => ({ price: zone.price, label: `매물대 ${i + 1} (${Math.round(zone.share * 100)}%)` })),
          )
        : null,
      spikes: on.has("volume") ? once("spikes", () => new Set(volumeSpikes(candles).map((s) => s.index))) : null,
    });
    fill($("indicator-legend"), [...on].map((key) => el("span", {}, INDICATOR_HELP[key]())));
  };

  live.on(() => {
    closes = candles.map((c) => c.close);
    cache = {};
    if (on.size) render();
  });

  for (const button of document.querySelectorAll("#indicator-toggles button")) {
    button.addEventListener("click", () => {
      const key = button.dataset.ind;
      if (on.has(key)) on.delete(key);
      else on.add(key);
      button.setAttribute("aria-pressed", String(on.has(key)));
      render();
    });
  }
}

// ----- 신호 요약 -----

function renderSignals(candles) {
  const trend = analyzeTrend(candles);
  const forecast = probabilisticForecast(candles, { horizon: 20 });
  const signals = buildSignals(candles, { trend, patternInfo: trend ? PATTERNS[trend.pattern] : null, forecast });
  const count = tallySignals(signals);
  fill(
    $("signal-tally"),
    ["up", "down", "warn", "neutral"].filter((tone) => count[tone]).map((tone) => el("span", { class: `tally ${tone}` }, `${TONE_LABEL[tone]} ${count[tone]}`)),
  );
  fill(
    $("signals"),
    signals.map((s) =>
      el(
        "li",
        { class: `signal ${s.tone}` },
        el("span", { class: "signal-label" }, s.label),
        el("strong", { class: "signal-value" }, s.value),
        el("span", { class: "signal-tone" }, TONE_LABEL[s.tone]),
        el("p", { class: "signal-detail" }, s.detail),
      ),
    ),
  );
}

// ----- 위험도 -----

/** 시장 지수 일봉. 지수 차트가 없는 공급자면 대표 ETF로 대신한다. 5분 동안은 받아 둔 값을 쓴다 */
function benchmarkCandles(symbol, entry) {
  if (benchmarkCache && Date.now() - benchmarkCache.at < 5 * 60_000) return benchmarkCache.promise;
  const promise = fetchBenchmark(symbol, entry);
  benchmarkCache = { at: Date.now(), promise };
  promise.catch(() => (benchmarkCache = null));
  return promise;
}

async function fetchBenchmark(symbol, entry) {
  const [indexId, etfId, name] =
    symbol.market === "US"
      ? ["SPX", "US.AMS.SPY", "S&P 500"]
      : entry?.board === "KOSDAQ"
        ? ["KOSDAQ", "KR.229200", "코스닥"]
        : ["KOSPI", "KR.069500", "코스피"];
  try {
    return { name, candles: (await api(`/api/indices/${indexId}/candles`)).value };
  } catch {
    return { name, candles: (await api(`/api/stocks/${etfId}/candles`)).value };
  }
}

async function loadRisk(symbol, entry, candles) {
  const seq = ++riskSeq; // 늦게 도착한 예전 계산이 새 결과를 덮지 않게
  const closes = candles.map((c) => c.close);
  const returns = closes.slice(1).map((c, i) => c / closes[i] - 1);
  const vol = annualVolatility(closes);
  const dd = maxDrawdown(closes);
  const worst = Math.min(...returns);
  const best = Math.max(...returns);
  const upDays = returns.filter((r) => r > 0).length / returns.length;
  const grade = vol === null ? "—" : vol < 0.2 ? "낮음" : vol < 0.35 ? "보통" : vol < 0.5 ? "높음" : "매우 높음";

  const rows = [
    ["변동성 (연)", vol === null ? "—" : el("span", {}, `${(vol * 100).toFixed(0)}% `, el("span", { class: "risk-grade" }, grade))],
    ["최대 낙폭 (MDD)", el("span", { class: "down" }, formatPercent(dd.maxDrawdown * 100)), `${candles[dd.peak].date} 고점 → ${candles[dd.trough].date}`],
    ["고점 대비 현재", el("span", { class: toneOf(dd.current) }, formatPercent(dd.current * 100))],
    ["하루 최대 상승 / 하락", el("span", {}, el("span", { class: "up" }, formatPercent(best * 100)), " / ", el("span", { class: "down" }, formatPercent(worst * 100)))],
    ["오른 날 비율", `${Math.round(upDays * 100)}%`],
  ];
  const paint = (extra = []) =>
    fill(
      $("risk"),
      [...rows, ...extra].flatMap(([term, value, hint]) => [el("dt", {}, term), el("dd", {}, value, hint ? el("small", { class: "risk-hint" }, hint) : null)]),
    );
  if (seq === 1) paint([["시장 민감도 (베타)", "계산 중…"]]);

  try {
    const bench = await benchmarkCandles(symbol, entry);
    if (seq !== riskSeq) return;
    const b = beta(candles, bench.candles);
    if (!b || b.beta === null) throw new Error("데이터 부족");
    const sense = b.beta < 0 ? "시장과 반대로 움직이는 편이에요" : b.beta > 1.2 ? "시장보다 크게 움직여요" : b.beta < 0.8 ? "시장보다 덜 움직여요" : "시장과 비슷하게 움직여요";
    paint([
      ["시장 민감도 (베타)", `${b.beta.toFixed(2)}`, `${bench.name}가 1% 움직일 때 약 ${b.beta.toFixed(1)}% · ${sense}`],
      ["시장과 같이 움직인 정도", `${b.correlation.toFixed(2)}`, "1에 가까울수록 시장과 같은 방향 (−1 ~ 1)"],
    ]);
  } catch {
    if (seq === riskSeq) paint([["시장 민감도 (베타)", "—", "시장 지수 데이터를 불러오지 못했어요"]]);
  }
}

// ----- 종목 비교 -----

function initCompare(id, name, candles) {
  const chart = createCompareChart($("compare-chart"));
  const items = [{ id, name, candles }];
  const ids = () => items.map((item) => item.id);

  const render = () => {
    const lines = normalizeToHundred(items.map((item) => item.candles));
    chart.setLines(items.map((item, i) => ({ name: item.name, points: lines[i] })));
    fill(
      $("compare-chips"),
      items.slice(1).map((item, i) =>
        el(
          "li",
          {},
          el(
            "button",
            { class: "chip", type: "button", "aria-label": `${item.name} 비교에서 빼기`, onclick: () => (items.splice(i + 1, 1), render()) },
            el("i", { class: "compare-dot", style: `background:${COMPARE_COLORS[i % COMPARE_COLORS.length]}` }),
            item.name,
            " ✕",
          ),
        ),
      ),
    );

    const base = items[0].candles;
    fill(
      $("compare-table"),
      el("thead", {}, el("tr", {}, ["종목", "기간 수익률", "연 변동성", "최대 낙폭", `${name}와 상관`].map((h) => el("th", { scope: "col" }, h)))),
      el(
        "tbody",
        {},
        items.map((item, i) => {
          const line = lines[i];
          const ret = line.length ? line.at(-1).value / 100 - 1 : null;
          const closes = item.candles.map((c) => c.close);
          const vol = annualVolatility(closes);
          const corr = i === 0 ? null : correlation(pairedReturns(item.candles, base));
          return el(
            "tr",
            {},
            el("th", { scope: "row" }, el("i", { class: "compare-dot", style: i ? `background:${COMPARE_COLORS[(i - 1) % COMPARE_COLORS.length]}` : "background:var(--accent)" }), item.name),
            el("td", { class: `num ${ret === null ? "" : toneOf(ret)}` }, ret === null ? "—" : formatPercent(ret * 100)),
            el("td", { class: "num" }, vol === null ? "—" : `${(vol * 100).toFixed(0)}%`),
            el("td", { class: "num down" }, formatPercent(maxDrawdown(closes).maxDrawdown * 100)),
            el("td", { class: "num" }, corr === null ? "—" : corr.toFixed(2)),
          );
        }),
      ),
    );
  };

  const add = async (otherId) => {
    if (!otherId || ids().includes(otherId) || items.length > MAX_COMPARE) return;
    const symbol = parseSymbolId(otherId);
    try {
      const { value } = await api(`/api/stocks/${encodeURIComponent(otherId)}/candles`);
      items.push({ id: otherId, name: findCatalogEntry(symbol)?.name ?? symbol.code, candles: value });
      render();
    } catch (error) {
      showMessage($("stock-error"), error.message);
    }
  };

  const picker = createStockPicker($("compare-picker"), {
    id: "compare-stock",
    compact: true,
    placeholder: "비교할 종목 추가 (예: SK하이닉스, AAPL)",
    onChange: () => {
      const chosen = picker.value();
      picker.clear();
      if (items.length > MAX_COMPARE) showMessage($("stock-error"), `비교는 ${MAX_COMPARE}개 종목까지 더할 수 있어요.`);
      else add(chosen);
    },
  });
  render();
  return render;
}

function initInsight(market, candles, news, newsUnavailable, live) {
  let newsByDay = assignNewsToTradingDays(news, candles, market);
  let markers = buildNewsMarkers(candles, newsByDay);
  let changes = changePercents(candles);
  let bigMoves = markers.filter((m) => m.kind !== "flat").reverse();
  let selected = null;

  const chart = createPriceChart($("chart"), { candles, market, onSelectDate: (date) => select(date) });
  chart.setMarkers(markers);
  chart.setRange("3M");
  // 일봉이 바뀌면 뉴스 표시를 다시 맞추고, 추세선·예측선·지표가 각자 다시 계산한 뒤 차트를 다시 그린다
  live.finally(() => chart.refresh());
  live.on(() => {
    newsByDay = assignNewsToTradingDays(news, candles, market);
    markers = buildNewsMarkers(candles, newsByDay);
    changes = changePercents(candles);
    bigMoves = markers.filter((m) => m.kind !== "flat").reverse();
    chart.setMarkers(markers);
    renderMoves();
    if (selected) renderNews();
  });

  const rangeButtons = [...document.querySelectorAll("#range button")];
  rangeButtons.forEach((button) =>
    button.addEventListener("click", () => {
      rangeButtons.forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      chart.setRange(button.dataset.range);
    }),
  );
  const analysis = createAnalysisState();
  initTrend(chart, candles, market, analysis, live);
  initForecast(chart, candles, market, analysis, live);
  initIndicators(chart, candles, live);

  // 큰 움직임 목록: 차트를 쓰기 어려운 키보드·스크린리더 사용자도 같은 기능을 쓸 수 있다
  const renderMoves = () => {
    if (bigMoves.length === 0) {
      $("moves").replaceChildren(
        el("li", { class: "sm muted" }, newsUnavailable ? "뉴스를 불러오지 못해 표시할 수 없어요." : "이 기간에 뉴스와 겹친 큰 움직임이 없어요."),
      );
      return;
    }
    $("moves").replaceChildren(
      ...bigMoves.map((m) =>
        el(
          "li",
          {},
          el(
            "button",
            { class: "chip", type: "button", "aria-pressed": String(selected === m.date), onclick: () => select(m.date) },
            m.date.slice(2).replaceAll("-", "."),
            el("span", { class: m.kind }, formatPercent(m.changePercent)),
          ),
        ),
      ),
    );
  };

  const renderNews = () => {
    $("news-reset").hidden = !selected;
    const info = $("day-info");
    if (selected) {
      $("news-title").textContent = formatDateLabel(selected);
      const candle = candles.find((c) => c.date === selected);
      const change = changes.get(selected) ?? 0;
      info.hidden = !candle;
      if (candle) {
        info.replaceChildren(
          `종가 ${formatPrice(candle.close, market)}  `,
          el("span", { class: toneOf(change) }, formatPercent(change)),
          `  ·  거래량 ${formatVolume(candle.volume)}`,
        );
      }
    } else {
      $("news-title").textContent = "관련 뉴스";
      info.hidden = true;
    }

    if (newsUnavailable) {
      $("news").replaceChildren(el("li", { class: "empty" }, newsUnavailable));
      return;
    }
    const items = selected ? newsByDay.get(selected) ?? [] : news.slice(0, 30);
    $("news").replaceChildren(
      ...(items.length
        ? items.map(newsItem)
        : [el("li", { class: "empty" }, selected ? "이 날 영향을 준 것으로 분류된 뉴스가 없어요." : "최근 뉴스가 없어요.")]),
    );
  };

  const select = (date) => {
    selected = date;
    chart.setSelected(date);
    renderMoves();
    renderNews();
  };

  $("news-reset").addEventListener("click", () => select(null));
  renderMoves();
  renderNews();
  return chart;
}


function newsItem(item) {
  const body = [
    el("span", { class: `news-thumb c${thumbIndex++ % 4}`, "aria-hidden": "true" }, icon("news", 20)),
    el(
      "span",
      {},
      el("span", { class: "news-row-title" }, item.title),
      el("span", { class: "news-row-meta" }, `${item.source} · ${formatKoreanDateTime(item.publishedAt)}`),
    ),
  ];
  // 데모 기사는 링크가 없다. 실제 기사는 원문을 새 창으로 연다.
  return el(
    "li",
    {},
    item.url
      ? el("a", { class: "news-row", href: item.url, target: "_blank", rel: "noopener noreferrer" }, ...body)
      : el("div", { class: "news-row" }, ...body),
  );
}

// ----- 시작 (모든 선언 뒤에 둔다) -----

const symbol = parseSymbolId(new URLSearchParams(location.search).get("id") ?? "");
if (!symbol) {
  showMessage($("stock-error"), "종목 주소가 올바르지 않아요. 예: /stock?id=KR.005930, /stock?id=US.NAS.AAPL");
} else {
  await main(symbol);
}
