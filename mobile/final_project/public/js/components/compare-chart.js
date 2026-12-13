// 종목 비교 차트: 여러 종목의 종가를 같은 날 100으로 맞춘 선으로 겹쳐 그린다.
import { ColorType, createChart, LineSeries } from "/vendor/lightweight-charts.mjs";

/** 비교 선 색: 첫 번째(기준 종목)는 테마 강조색, 나머지는 고정 색 */
export const COMPARE_COLORS = ["#f59e0b", "#a855f7", "#22c55e", "#ef4444"];

function palette(container) {
  const style = getComputedStyle(container);
  const cssVar = (name) => style.getPropertyValue(name).trim();
  return { text: cssVar("--muted"), grid: cssVar("--line"), accent: cssVar("--accent"), crosshair: cssVar("--line-strong") };
}

export function createCompareChart(container) {
  let colors = palette(container);
  const chart = createChart(container, {
    autoSize: true,
    layout: { attributionLogo: false, background: { type: ColorType.Solid, color: "transparent" }, textColor: colors.text, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 12 },
    grid: { vertLines: { visible: false }, horzLines: { color: colors.grid } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
    handleScroll: false,
    handleScale: false,
    localization: { locale: "ko-KR" },
  });
  let series = [];
  let last = [];

  const draw = (lines) => {
    last = lines;
    series.forEach((s) => chart.removeSeries(s));
    series = lines.map(({ points, name }, i) => {
      const s = chart.addSeries(LineSeries, {
        color: i === 0 ? colors.accent : COMPARE_COLORS[(i - 1) % COMPARE_COLORS.length],
        lineWidth: i === 0 ? 3 : 2,
        priceLineVisible: false,
        title: name,
        priceFormat: { type: "price", precision: 1, minMove: 0.1 },
      });
      s.setData(points.map((p) => ({ time: p.date, value: p.value })));
      return s;
    });
    chart.timeScale().fitContent();
  };

  const applyTheme = () => {
    colors = palette(container);
    chart.applyOptions({ layout: { textColor: colors.text }, grid: { horzLines: { color: colors.grid } } });
    draw(last);
  };
  window.addEventListener("themechange", applyTheme);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

  return {
    /** @param {{ name: string, points: { date: string, value: number }[] }[]} lines 첫 번째가 기준 종목 */
    setLines: draw,
  };
}
