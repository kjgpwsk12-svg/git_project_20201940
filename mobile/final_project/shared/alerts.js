// 관심종목 알림: 조건 종류, 설명 문장, 종목 상태(snapshot)로 조건을 확인하는 규칙.
// 저장과 화면은 브라우저(public/js/core/alerts.js)가 맡고, 여기서는 계산만 한다.

import { formatPrice } from "./format.js";

const pctText = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

/**
 * 조건 종류. value가 필요한 조건은 unit과 defaultValue가 있다.
 * test(snapshot, value, fmt) → 조건을 만족하면 화면에 보일 한 줄, 아니면 null
 */
export const ALERT_TYPES = {
  "price-above": {
    label: "가격이 이 값 이상",
    unit: "price",
    describe: (v, fmt) => `${fmt(v)} 이상 도달`,
    test: (s, v, fmt) => (s.price >= v ? `현재가 ${fmt(s.price)}로 목표가 ${fmt(v)}에 도달했어요` : null),
  },
  "price-below": {
    label: "가격이 이 값 이하",
    unit: "price",
    describe: (v, fmt) => `${fmt(v)} 이하 하락`,
    test: (s, v, fmt) => (s.price <= v ? `현재가 ${fmt(s.price)}로 기준가 ${fmt(v)} 아래로 내려왔어요` : null),
  },
  "change-above": {
    label: "하루 상승률이 이 값 이상",
    unit: "percent",
    defaultValue: 5,
    describe: (v) => `하루 ${pctText(v)} 이상 상승`,
    test: (s, v) => (s.changePercent !== null && s.changePercent >= v ? `오늘 ${pctText(s.changePercent)} 올랐어요` : null),
  },
  "change-below": {
    label: "하루 하락률이 이 값 이상",
    unit: "percent",
    defaultValue: 5,
    describe: (v) => `하루 ${pctText(-v)} 이상 하락`,
    test: (s, v) => (s.changePercent !== null && s.changePercent <= -v ? `오늘 ${pctText(s.changePercent)} 내렸어요` : null),
  },
  "rsi-below": {
    label: "RSI가 이 값 이하 (과매도)",
    unit: "number",
    defaultValue: 30,
    describe: (v) => `RSI ${v} 이하`,
    test: (s, v) => (s.rsi !== null && s.rsi <= v ? `RSI가 ${s.rsi.toFixed(0)}로 기준 ${v} 이하예요${s.rsi <= 30 ? " (과매도 구간)" : ""}` : null),
  },
  "rsi-above": {
    label: "RSI가 이 값 이상 (과매수)",
    unit: "number",
    defaultValue: 70,
    describe: (v) => `RSI ${v} 이상`,
    test: (s, v) => (s.rsi !== null && s.rsi >= v ? `RSI가 ${s.rsi.toFixed(0)}로 기준 ${v} 이상이에요${s.rsi >= 70 ? " (과매수 구간)" : ""}` : null),
  },
  "break-resistance": {
    label: "추세선 저항선 돌파",
    describe: () => "저항선 돌파",
    test: (s) => (s.trend?.breakout === "above" ? `${s.trend.name}의 저항선 위로 올라섰어요` : null),
  },
  "break-support": {
    label: "추세선 지지선 이탈",
    describe: () => "지지선 이탈",
    test: (s) => (s.trend?.breakout === "below" ? `${s.trend.name}의 지지선 아래로 내려갔어요` : null),
  },
  "golden-cross": {
    label: "골든크로스 (5일선이 20일선 위로)",
    describe: () => "골든크로스",
    test: (s) => (s.cross?.type === "golden" && s.cross.daysAgo === 0 ? "5일선이 20일선을 위로 뚫었어요" : null),
  },
  "dead-cross": {
    label: "데드크로스 (5일선이 20일선 아래로)",
    describe: () => "데드크로스",
    test: (s) => (s.cross?.type === "dead" && s.cross.daysAgo === 0 ? "5일선이 20일선을 아래로 뚫었어요" : null),
  },
  "volume-spike": {
    label: "거래량이 평소의 이 배 이상",
    unit: "number",
    defaultValue: 2,
    describe: (v) => `거래량 평소의 ${v}배 이상`,
    test: (s, v) => (s.volumeRatio !== null && s.volumeRatio >= v ? `거래량이 평소의 ${s.volumeRatio.toFixed(1)}배예요` : null),
  },
};

/** 알림 한 건을 사람이 읽는 조건 문장으로 */
export function describeAlert(alert, formatPrice = String) {
  const type = ALERT_TYPES[alert.type];
  return type ? type.describe(alert.value, formatPrice) : alert.type;
}

/** 입력 확인. 문제가 있으면 안내 문장, 없으면 null */
export function validateAlert({ type, value }) {
  const def = ALERT_TYPES[type];
  if (!def) return "알림 조건을 골라 주세요.";
  if (!def.unit) return null;
  if (!Number.isFinite(value) || value <= 0) return "0보다 큰 숫자를 입력해 주세요.";
  if (def.unit === "number" && type.startsWith("rsi") && value >= 100) return "RSI는 0~100 사이예요.";
  return null;
}

/**
 * 켜진 알림을 종목 상태와 비교한다.
 * - 한 번 알림(repeat: false): 울리면 꺼진다.
 * - 반복 알림(repeat: true): 같은 거래일에는 한 번만 울린다.
 * @param {{ id: string, symbolId: string, type: string, value?: number, enabled: boolean, repeat?: boolean, lastFiredDate?: string }[]} alerts
 * @param {Record<string, ReturnType<import("./snapshot.js").buildSnapshot>>} snapshots 종목 ID → 상태
 * @param {string} nowIso
 * @returns {{ alerts: typeof alerts, fired: { alertId: string, symbolId: string, type: string, message: string, date: string, at: string }[] }}
 */
export function evaluateAlerts(alerts, snapshots, nowIso) {
  const fired = [];
  const next = alerts.map((alert) => {
    const s = snapshots[alert.symbolId];
    const def = ALERT_TYPES[alert.type];
    if (!alert.enabled || !s || !def) return alert;
    if (alert.repeat && alert.lastFiredDate === s.date) return alert;
    const market = alert.symbolId.startsWith("KR.") ? "KR" : "US";
    const message = def.test(s, alert.value, (p) => formatPrice(p, market));
    if (!message) return alert;
    fired.push({ alertId: alert.id, symbolId: alert.symbolId, type: alert.type, message, date: s.date, at: nowIso });
    return { ...alert, enabled: alert.repeat ? true : false, lastFiredDate: s.date, lastFiredAt: nowIso };
  });
  return { alerts: next, fired };
}
