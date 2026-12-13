// 관심종목 알림: 조건 저장(이 브라우저), 1분마다 조건 확인, 울린 알림함, 상단바 종 아이콘.
// 조건 계산은 shared/alerts.js, 종목 상태는 서버 /api/snapshots가 맡는다.
import { evaluateAlerts } from "/shared/alerts.js";
import { findCatalogEntry, parseSymbolId } from "/shared/symbols.js";
import { api } from "./api.js";
import { el, icon } from "./dom.js";
import { everyVisible } from "./quotes.js";
import { showToast } from "./ui.js";

const ALERTS_KEY = "econova-alerts";
const INBOX_KEY = "econova-alert-inbox";
const INBOX_MAX = 100;
const CHECK_MS = 60_000;

const listeners = new Set();
const read = (key) => {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 공간이 막혀 있으면 이번 화면에서만 유지된다
  }
  listeners.forEach((fn) => fn());
};

export const getAlerts = () => read(ALERTS_KEY);
export const getInbox = () => read(INBOX_KEY);
export const unreadCount = () => getInbox().filter((n) => !n.read).length;
export const onAlertsChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));
window.addEventListener("storage", (e) => {
  if (e.key === ALERTS_KEY || e.key === INBOX_KEY) listeners.forEach((fn) => fn());
});

export function stockName(id) {
  const symbol = parseSymbolId(id);
  return findCatalogEntry(symbol)?.name ?? symbol?.code ?? id;
}

/** 같은 종목·조건·값의 켜진 알림이 이미 있으면 null을 돌려준다 */
export function addAlert({ symbolId, type, value = null, repeat = false }) {
  if (getAlerts().some((a) => a.enabled && a.symbolId === symbolId && a.type === type && a.value === value)) return null;
  const alert = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, symbolId, type, value, repeat, enabled: true, createdAt: new Date().toISOString() };
  write(ALERTS_KEY, [...getAlerts(), alert]);
  checkAlerts();
  return alert;
}

export function updateAlert(id, patch) {
  // 다시 켜면 "오늘 이미 울림" 기록을 지워 바로 다시 확인되게 한다
  if (patch.enabled === true) patch = { ...patch, lastFiredDate: null };
  write(ALERTS_KEY, getAlerts().map((a) => (a.id === id ? { ...a, ...patch } : a)));
}

export function removeAlert(id) {
  write(ALERTS_KEY, getAlerts().filter((a) => a.id !== id));
}

export function markAllRead() {
  if (!getInbox().some((n) => !n.read)) return; // 바꿀 게 없으면 다른 탭에 알리지 않는다
  write(INBOX_KEY, getInbox().map((n) => ({ ...n, read: true })));
}

export function clearInbox() {
  write(INBOX_KEY, []);
}

let checking = null;
/** 켜진 알림의 종목 상태를 받아 조건을 확인한다. 울린 알림은 알림함·토스트·(허용했다면) 브라우저 알림으로 알린다 */
export function checkAlerts() {
  checking ??= (async () => {
    const active = getAlerts().filter((a) => a.enabled);
    if (!active.length) return;
    const ids = [...new Set(active.map((a) => a.symbolId))].slice(0, 60);
    const { results } = await api(`/api/snapshots?ids=${encodeURIComponent(ids.join(","))}`);
    const snapshots = Object.fromEntries(results.filter((r) => r.snapshot).map((r) => [r.id, r.snapshot]));
    // 다른 탭이 그 사이 바꿨을 수 있으니 최신 저장값으로 다시 확인한다
    const { alerts, fired } = evaluateAlerts(getAlerts(), snapshots, new Date().toISOString());
    if (!fired.length) return;
    write(ALERTS_KEY, alerts);
    // 창을 여러 개 열어 둬 같은 알림이 같은 분에 두 번 울리면 한 번만 남긴다
    const inbox = getInbox();
    const seen = new Set(inbox.map((n) => n.id));
    const notes = fired.map((f) => ({ ...f, id: `${f.alertId}:${f.at.slice(0, 16)}`, name: stockName(f.symbolId), read: false })).filter((n) => !seen.has(n.id));
    if (!notes.length) return;
    write(INBOX_KEY, [...notes.reverse(), ...inbox].slice(0, INBOX_MAX));
    showToast(notes.length === 1 ? `🔔 ${notes[0].name}: ${notes[0].message}` : `🔔 알림 ${notes.length}개가 울렸어요`);
    if ("Notification" in window && Notification.permission === "granted") {
      for (const n of notes) new Notification(`ECONOVA · ${n.name}`, { body: n.message, tag: n.id }); // tag가 같으면 브라우저가 한 번만 띄운다
    }
  })()
    .then(() => true)
    .catch((error) => {
      console.warn("알림 확인 실패", error.message);
      return false;
    })
    .finally(() => (checking = null));
  return checking;
}

/** 상단바 종 버튼: 안 읽은 알림 수와 최근 알림 목록 */
export function alertBell() {
  const badge = el("span", { class: "bell-badge", hidden: true });
  const panel = el("div", { class: "bell-panel", id: "bell-panel", hidden: true, role: "dialog", "aria-label": "알림" });
  const button = el("button", { class: "icon-btn bell-btn", type: "button", "aria-expanded": "false", "aria-controls": "bell-panel" }, icon("bell", 17), badge);

  const draw = () => {
    const unread = unreadCount();
    badge.hidden = unread === 0;
    badge.textContent = unread > 9 ? "9+" : String(unread);
    button.setAttribute("aria-label", unread ? `알림 ${unread}개 안 읽음` : "알림");
    if (panel.hidden) return;
    const inbox = getInbox().slice(0, 8);
    panel.replaceChildren(
      el("div", { class: "bell-head" }, el("strong", {}, "알림"), el("a", { href: "/alerts" }, "알림 관리")),
      inbox.length
        ? el(
            "ul",
            { class: "bell-list" },
            inbox.map((n) =>
              el(
                "li",
                { class: n.read && !fresh.has(n.id) ? "" : "unread" },
                el("a", { href: `/stock?id=${encodeURIComponent(n.symbolId)}` }, el("strong", {}, n.name), el("span", {}, n.message), el("small", {}, new Date(n.at).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }))),
              ),
            ),
          )
        : el("p", { class: "bell-empty" }, getAlerts().length ? "아직 울린 알림이 없어요." : "종목 페이지에서 알림 조건을 걸어 보세요."),
    );
  };

  // 패널을 연 순간 안 읽었던 알림은 열려 있는 동안 계속 강조한다
  let fresh = new Set();
  const toggle = (open) => {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) {
      fresh = new Set(getInbox().filter((n) => !n.read).map((n) => n.id));
      draw();
      markAllRead();
    }
  };
  button.addEventListener("click", () => toggle(panel.hidden));
  document.addEventListener("click", (e) => {
    if (!panel.hidden && !e.target.closest(".bell")) toggle(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) {
      toggle(false);
      button.focus();
    }
  });
  onAlertsChange(draw);
  draw();
  return el("div", { class: "bell" }, button, panel);
}

/** 모든 화면에서 1분마다 알림 조건을 확인한다 (탭이 보일 때만) */
export function startAlertRunner() {
  checkAlerts();
  everyVisible(CHECK_MS, checkAlerts);
}
