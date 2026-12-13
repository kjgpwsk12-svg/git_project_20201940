// 정규장 운영 상태. 주말은 반영하지만 공휴일은 반영하지 않는다(화면에 함께 안내).
import { toMarketLocal } from "./news-markers.js";

export const SESSIONS = {
  KR: { open: 9 * 60, close: 15 * 60 + 30, label: "한국" },
  US: { open: 9 * 60 + 30, close: 16 * 60, label: "미국" },
};

function weekdayOf(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/**
 * @param {"KR" | "US"} market
 * @param {Date} [now]
 * @returns {{ state: "open" | "closed", label: string, detail: string }}
 */
export function marketStatus(market, now = new Date()) {
  const { date, minutes } = toMarketLocal(now.toISOString(), market);
  const session = SESSIONS[market];
  const day = weekdayOf(date);
  const weekend = day === 0 || day === 6;
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const hours = `${fmt(session.open)}–${fmt(session.close)} 현지`;

  if (!weekend && minutes >= session.open && minutes < session.close) {
    return { state: "open", label: "장중", detail: hours };
  }
  if (!weekend && minutes < session.open) {
    return { state: "closed", label: "개장 전", detail: hours };
  }
  return { state: "closed", label: "장 마감", detail: hours };
}

/**
 * 다음 개장·마감까지 남은 시간 (주말 반영, 공휴일 미반영)
 * @returns {{ event: "open" | "close", minutes: number, weekday: number }} weekday: 그 일이 일어나는 현지 요일 (0=일)
 */
export function nextSessionChange(market, now = new Date()) {
  const { date, minutes } = toMarketLocal(now.toISOString(), market);
  const session = SESSIONS[market];
  const day = weekdayOf(date);
  const weekday = day !== 0 && day !== 6;
  if (weekday && minutes >= session.open && minutes < session.close) return { event: "close", minutes: session.close - minutes, weekday: day };
  if (weekday && minutes < session.open) return { event: "open", minutes: session.open - minutes, weekday: day };
  // 오늘 장이 끝났거나 주말이면 다음 평일 개장
  let add = 1;
  while ([0, 6].includes((day + add) % 7)) add++;
  return { event: "open", minutes: add * 1440 - minutes + session.open, weekday: (day + add) % 7 };
}

/** 남은 시간을 짧은 문장으로: "마감까지 2시간 5분", "개장까지 35분", "월요일 개장" */
export function describeSessionChange({ event, minutes, weekday }) {
  const what = event === "open" ? "개장" : "마감";
  if (minutes >= 1440) return `${"일월화수목금토"[weekday]}요일 ${what}`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${what}까지 ${h ? `${h}시간 ` : ""}${m}분`;
}
