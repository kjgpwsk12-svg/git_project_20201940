// 기사에 나온 종목 찾기: 제목·요약에 종목 이름(또는 한글 별칭)이 있으면 관련 종목으로 본다.
import { CATALOG } from "./symbols.js";

// 이름이 너무 짧거나 흔한 낱말과 겹치면 엉뚱한 기사에 붙으므로, 두 글자 이상만 쓰고 영문 이름은 낱말 단위로 맞춘다
const TERMS = CATALOG.map((entry) => {
  const words = [entry.name, ...(entry.aliases ?? "").split(/[,\s]+/)].map((w) => w.trim()).filter((w) => w.length >= 2);
  return { entry, words };
});

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * @param {{ title?: string, summary?: string }} item
 * @param {number} [limit]
 * @returns {typeof CATALOG} 제목에 나온 종목을 먼저, 그다음 요약에 나온 종목
 */
export function findRelatedStocks(item, limit = 4) {
  const title = item.title ?? "";
  const summary = item.summary ?? "";
  const scored = [];
  for (const { entry, words } of TERMS) {
    let score = 0;
    for (const word of words) {
      const re = /^[A-Za-z0-9 .&-]+$/.test(word) ? new RegExp(`(^|[^A-Za-z])${escape(word)}($|[^A-Za-z])`, "i") : null;
      const has = (text) => (re ? re.test(text) : text.includes(word));
      if (has(title)) score = Math.max(score, 2);
      else if (has(summary)) score = Math.max(score, 1);
    }
    if (score) scored.push({ entry, score });
  }
  // "삼성전자우"처럼 다른 이름을 품은 이름이 함께 걸리면 긴 이름만 남긴다
  const names = scored.map((s) => s.entry.name);
  return scored
    .filter((s) => !names.some((other) => other !== s.entry.name && other.includes(s.entry.name) && scored.find((x) => x.entry.name === other).score >= s.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.entry);
}
