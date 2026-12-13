// 알림 관리: 걸어 둔 알림 목록(켜기·끄기·삭제), 새 알림 추가, 울린 알림함
import { ALERT_TYPES, describeAlert, validateAlert } from "/shared/alerts.js";
import { formatPrice } from "/shared/format.js";
import { parseSymbolId } from "/shared/symbols.js";
import { createStockPicker } from "../components/stock-picker.js";
import { addAlert, checkAlerts, clearInbox, getAlerts, getInbox, markAllRead, onAlertsChange, removeAlert, stockName, updateAlert } from "../core/alerts.js";
import { $, el, fill, icon } from "../core/dom.js";
import { fetchQuotes } from "../core/quotes.js";
import { initShell } from "../core/shell.js";
import { showMessage, showToast } from "../core/ui.js";

initShell();

const marketOf = (id) => (id.startsWith("KR.") ? "KR" : "US");
// 이 화면을 열 때 안 읽었던 알림은 화면을 보는 동안 계속 강조한다
const fresh = new Set(getInbox().filter((n) => !n.read).map((n) => n.id));
const when = (iso) => new Date(iso).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" });

function stockLink(id) {
  const symbol = parseSymbolId(id);
  return el(
    "a",
    { class: "sym", href: `/stock?id=${encodeURIComponent(id)}` },
    el("span", { class: `sym-logo ${symbol.market === "KR" ? "kr" : "us"}`, "aria-hidden": "true" }, stockName(id).slice(0, 1)),
    el("span", {}, el("span", { class: "sym-name" }, stockName(id)), el("span", { class: "sym-code" }, symbol.code)),
  );
}

function render() {
  const alerts = getAlerts();
  $("rules-count").textContent = alerts.length ? `켜짐 ${alerts.filter((a) => a.enabled).length} / ${alerts.length}` : "";
  fill(
    $("rules"),
    alerts.length
      ? [...alerts].reverse().map((a) => {
          const fmt = (p) => formatPrice(p, marketOf(a.symbolId));
          return el(
            "tr",
            { class: a.enabled ? "" : "is-off" },
            el("td", {}, stockLink(a.symbolId)),
            el("td", {}, describeAlert(a, fmt), el("small", { class: "muted alerts-mode" }, a.repeat ? " · 조건마다" : " · 한 번")),
            el("td", { class: "hide-sm" }, a.enabled ? el("span", { class: "alert-state on" }, "켜짐") : el("span", { class: "alert-state" }, a.lastFiredAt ? `울림 ${when(a.lastFiredAt)}` : "꺼짐")),
            el(
              "td",
              { class: "right alerts-actions" },
              el("button", { class: "btn ghost sm", type: "button", onclick: () => updateAlert(a.id, { enabled: !a.enabled }) }, a.enabled ? "끄기" : "켜기"),
              el("button", { class: "icon-btn", type: "button", "aria-label": `${stockName(a.symbolId)} ${describeAlert(a, fmt)} 알림 삭제`, onclick: () => removeAlert(a.id) }, icon("trash", 15)),
            ),
          );
        })
      : [el("tr", {}, el("td", { colspan: 4, class: "empty" }, "걸어 둔 알림이 없어요. 종목 페이지의 \"알림 설정\"이나 위의 \"알림 추가\"로 만들어 보세요."))],
  );

  const inbox = getInbox();
  fill(
    $("inbox"),
    inbox.length
      ? inbox.map((n) =>
          el(
            "li",
            { class: n.read && !fresh.has(n.id) ? "" : "unread" },
            el("a", { href: `/stock?id=${encodeURIComponent(n.symbolId)}` }, el("strong", {}, n.name), el("span", {}, n.message), el("small", {}, `${when(n.at)} · ${n.date} 시세 기준`)),
          ),
        )
      : [el("li", { class: "empty" }, "아직 울린 알림이 없어요.")],
  );
  $("clear-inbox").disabled = inbox.length === 0;
  $("notify-permission").hidden = !("Notification" in window) || Notification.permission !== "default";
}

// ----- 알림 추가 -----

const dialog = $("add-dialog");
const typeSelect = $("add-type");
const valueInput = $("add-value");
let currentPrice = null;
typeSelect.replaceChildren(...Object.entries(ALERT_TYPES).map(([value, def]) => el("option", { value }, def.label)));
const picker = createStockPicker($("add-picker"), {
  id: "add-stock",
  onChange: async () => {
    currentPrice = null;
    const id = picker.value();
    syncValue();
    if (!id) return;
    const price = (await fetchQuotes([id]).catch(() => ({})))[id]?.quote?.price ?? null;
    if (picker.value() !== id) return; // 그 사이 다른 종목을 골랐으면 버린다
    currentPrice = price;
    syncValue();
  },
});

function syncValue() {
  const type = typeSelect.value;
  const def = ALERT_TYPES[type];
  const id = picker.value();
  const market = id ? marketOf(id) : "KR";
  $("add-value-field").hidden = !def.unit;
  $("add-value-label").textContent =
    def.unit === "price"
      ? `가격 (${market === "KR" ? "원" : "달러"})${currentPrice ? ` · 현재가 ${formatPrice(currentPrice, market)}` : ""}`
      : def.unit === "percent"
        ? "변동률 (%)"
        : type.startsWith("rsi")
          ? "RSI (0~100)"
          : "평소 거래량의 몇 배";
  const round = (p) => (market === "KR" ? Math.round(p / 10) * 10 : Math.round(p * 100) / 100);
  valueInput.value =
    def.unit === "price" ? (currentPrice ? round(currentPrice * (type === "price-above" ? 1.05 : 0.95)) : "") : (def.defaultValue ?? "");
}

typeSelect.addEventListener("change", syncValue);
$("add-btn").addEventListener("click", () => {
  $("add-message").hidden = true;
  syncValue();
  dialog.showModal();
});
$("add-cancel").addEventListener("click", () => dialog.close());
$("add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const symbolId = picker.value();
  const type = typeSelect.value;
  const def = ALERT_TYPES[type];
  const value = def.unit ? Number(valueInput.value.replaceAll(",", "").trim()) : null;
  const error = symbolId ? validateAlert({ type, value }) : "종목을 골라 주세요.";
  if (error) {
    showMessage($("add-message"), error);
    return;
  }
  if (!addAlert({ symbolId, type, value, repeat: $("add-repeat").checked })) {
    showMessage($("add-message"), "이미 같은 알림이 켜져 있어요.");
    return;
  }
  dialog.close();
  showToast(`${stockName(symbolId)} 알림을 걸었어요`);
});

// ----- 확인·알림함 -----

$("check-now").addEventListener("click", async () => {
  $("check-status").textContent = "확인 중…";
  const ok = await checkAlerts();
  $("check-status").textContent = ok ? `${new Date().toLocaleTimeString("ko-KR")}에 확인했어요` : "확인하지 못했어요. 잠시 후 다시 시도해 주세요.";
});
$("clear-inbox").addEventListener("click", () => {
  clearInbox();
  showToast("울린 알림을 지웠어요");
});
$("notify-permission").addEventListener("click", () => Promise.resolve(Notification.requestPermission()).then(render));

onAlertsChange(render);
render();
// 이 화면을 열었으면 울린 알림은 읽은 것으로 본다
markAllRead();
