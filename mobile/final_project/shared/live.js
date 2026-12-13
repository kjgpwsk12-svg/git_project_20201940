// 실시간 갱신: 새로 받은 현재가를 오늘 일봉에 반영한다.
// 일봉은 서버에서 10분 동안 캐시되므로, 그 사이에는 1분마다 받는 현재가로 마지막 봉을 고친다.

/**
 * @param {{ date: string, open: number, high: number, low: number, close: number, volume: number }[]} candles 오래된 순
 * @param {{ price: number, volume?: number }} quote
 * @param {string} today 시장 현지 날짜 (YYYY-MM-DD)
 * @param {boolean} open 지금 장이 열려 있는지. 장이 닫혀 있으면 새 봉을 만들지 않는다.
 * @returns {null | typeof candles} 바뀐 게 없으면 null, 있으면 새 배열
 */
export function mergeQuote(candles, quote, today, open) {
  const price = quote?.price;
  if (!candles.length || !Number.isFinite(price) || price <= 0) return null;
  const last = candles.at(-1);
  if (last.date === today) {
    const next = {
      ...last,
      close: price,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
      volume: Math.max(last.volume, quote.volume ?? 0),
    };
    if (next.close === last.close && next.high === last.high && next.low === last.low && next.volume === last.volume) return null;
    return [...candles.slice(0, -1), next];
  }
  if (last.date < today && open) {
    return [...candles, { date: today, open: price, high: price, low: price, close: price, volume: quote.volume ?? 0 }];
  }
  return null;
}

/** 두 일봉 배열이 같은지 (길이와 마지막 두 봉만 비교 — 과거 봉은 바뀌지 않는다) */
export function sameCandles(a, b) {
  if (a.length !== b.length) return false;
  for (const i of [a.length - 1, a.length - 2]) {
    if (i < 0) continue;
    const x = a[i];
    const y = b[i];
    if (x.date !== y.date || x.close !== y.close || x.high !== y.high || x.low !== y.low || x.volume !== y.volume) return false;
  }
  return true;
}
