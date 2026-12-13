// lightweight-charts로 일봉 + 거래량 + 뉴스 표시 + 추세선 + 확률 예측선을 그린다.
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  LineSeries,
  LineStyle,
} from "/vendor/lightweight-charts.mjs";

const RANGE_BARS = { "1M": 22, "3M": 66, "6M": 132, ALL: Infinity };

/** 이동평균선 색: 어두운·밝은 테마 모두에서 구분되는 고정 색 */
export const MA_COLORS = { 5: "#f59e0b", 20: "#a855f7", 60: "#22c55e", 120: "#64748b" };

/** 차트가 들어 있는 카드의 색 토큰을 읽는다 (어두운 카드 안에서는 어두운 색) */
function palette(container) {
  const style = getComputedStyle(container);
  const cssVar = (name) => style.getPropertyValue(name).trim();
  return {
    text: cssVar("--muted"),
    grid: cssVar("--line"),
    up: cssVar("--up"),
    down: cssVar("--down"),
    accent: cssVar("--accent"),
    foreground: cssVar("--text"),
    crosshair: cssVar("--line-strong"),
  };
}

/** 차트가 돌려주는 시간 값을 YYYY-MM-DD로 맞춘다 */
function timeToDate(time) {
  if (typeof time === "string") return time;
  if (typeof time === "number") return new Date(time * 1000).toISOString().slice(0, 10);
  const pad = (n) => String(n).padStart(2, "0");
  return `${time.year}-${pad(time.month)}-${pad(time.day)}`;
}

/**
 * @param {HTMLElement} container
 * @param {{ candles: object[], market: "KR" | "US", onSelectDate: (date: string) => void }} options
 */
export function createPriceChart(container, { candles, market, onSelectDate }) {
  let colors = palette(container);
  const chart = createChart(container, {
    autoSize: true,
    layout: {
      // 차트 왼쪽 아래 TradingView 로고 대신 푸터에 출처를 적는다
      attributionLogo: false,
      background: { type: ColorType.Solid, color: "transparent" },
      textColor: colors.text,
      fontFamily: getComputedStyle(document.body).fontFamily,
      fontSize: 12,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: colors.grid } },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: colors.crosshair, labelBackgroundColor: colors.crosshair },
      horzLine: { color: colors.crosshair, labelBackgroundColor: colors.crosshair },
    },
    // 가격 축 폭을 확보해 현재가 라벨과 눈금이 붙지 않게 한다
    rightPriceScale: { borderVisible: false, minimumWidth: 64 },
    // 양 끝을 고정해 데이터 밖으로 밀려나지 않게 하고, 최신 봉을 오른쪽 끝에 붙인다
    timeScale: {
      borderVisible: false,
      fixLeftEdge: true,
      fixRightEdge: true,
      rightOffset: 0,
      lockVisibleTimeRangeOnResize: true,
    },
    // 관성 스크롤과 세로 끌기를 꺼서 차트가 튀지 않게 한다. 좌우 이동은 끌기·아래 스크롤 바로.
    kineticScroll: { mouse: false, touch: false },
    handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: { time: true, price: false }, axisDoubleClickReset: true },
    localization: { locale: "ko-KR" },
  });

  // ----- 좌우 스크롤 바 -----
  const scroller = document.createElement("input");
  scroller.type = "range";
  scroller.className = "chart-scroll";
  scroller.setAttribute("aria-label", "차트 기간 이동 (왼쪽: 과거, 오른쪽: 최근)");
  scroller.min = "0";
  scroller.step = "1";
  container.after(scroller);
  let syncing = false;
  let extraBars = 0; // 예측선·추세선이 마지막 봉 뒤로 이어지는 봉 수

  /** 지금 보이는 봉 개수와 오른쪽 끝 위치로 스크롤 바를 맞춘다 */
  const syncScroller = () => {
    const range = chart.timeScale().getVisibleLogicalRange();
    if (!range) return;
    const width = Math.max(1, range.to - range.from);
    const maxRight = candles.length - 1 + extraBars;
    const minRight = Math.min(maxRight, Math.round(width));
    scroller.min = String(minRight);
    scroller.max = String(maxRight);
    scroller.hidden = minRight >= maxRight; // 전체가 다 보이면 숨긴다
    syncing = true;
    scroller.value = String(Math.round(Math.min(maxRight, Math.max(minRight, range.to))));
    syncing = false;
  };

  scroller.addEventListener("input", () => {
    if (syncing) return;
    const range = chart.timeScale().getVisibleLogicalRange();
    if (!range) return;
    const width = range.to - range.from;
    const right = Number(scroller.value);
    chart.timeScale().setVisibleLogicalRange({ from: right - width, to: right });
  });
  chart.timeScale().subscribeVisibleLogicalRangeChange(syncScroller);

  const candleColors = (c) => ({
    upColor: c.up,
    downColor: c.down,
    borderUpColor: c.up,
    borderDownColor: c.down,
    wickUpColor: c.up,
    wickDownColor: c.down,
  });

  const candleSeries = chart.addSeries(CandlestickSeries, {
    ...candleColors(colors),
    priceFormat:
      market === "KR" ? { type: "price", precision: 0, minMove: 1 } : { type: "price", precision: 2, minMove: 0.01 },
  });
  candleSeries.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.26 } });

  const volumeSeries = chart.addSeries(HistogramSeries, {
    priceScaleId: "volume",
    priceFormat: { type: "volume" },
    lastValueVisible: false,
    priceLineVisible: false,
  });
  chart.priceScale("volume").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });

  // ----- 확률 예측선: 중앙(50%) 점선 + 비율별 범위 위·아래 선 (바깥 범위일수록 옅게) -----
  const lineOptions = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false };
  const forecastSeries = chart.addSeries(LineSeries, {
    ...lineOptions,
    lineWidth: 2,
    lineStyle: LineStyle.Dashed,
    crosshairMarkerVisible: true,
    lastValueVisible: true,
    title: "중앙",
  });
  const BAND_STYLES = [
    { lineStyle: LineStyle.Solid, alpha: "cc" },
    { lineStyle: LineStyle.Dashed, alpha: "88" },
    { lineStyle: LineStyle.Dotted, alpha: "66" },
  ];
  const bandSeries = BAND_STYLES.map(({ lineStyle }) =>
    [0, 1].map(() => chart.addSeries(LineSeries, { ...lineOptions, lineWidth: 1, lineStyle, lastValueVisible: true })),
  );
  let forecast = null;

  const drawForecast = () => {
    const dates = forecast?.dates ?? [];
    const toData = (values) => dates.map((time, i) => ({ time, value: values[i] }));
    forecastSeries.applyOptions({ color: colors.accent });
    forecastSeries.setData(forecast ? toData(forecast.center) : []);
    bandSeries.forEach((pair, i) => {
      const band = forecast?.bands[i];
      pair.forEach((s, j) => {
        // 범위를 여러 개 그릴 때는 가격 축 라벨이 겹치므로 하나일 때만 단다
        s.applyOptions({
          color: `${colors.accent}${BAND_STYLES[i].alpha}`,
          title: band ? `${band.level}% ${j ? "하단" : "상단"}` : "",
          lastValueVisible: forecast?.bands.length === 1,
        });
        s.setData(band ? toData(j ? band.lower : band.upper) : []);
      });
    });
  };

  // ----- 추세선: 저항선·지지선(과거 실선 → 미래 점선) + 중심 추세선 -----
  const TREND_LINES = [
    { key: "resistance", title: "저항", width: 2 },
    { key: "support", title: "지지", width: 2 },
    { key: "center", title: "추세", width: 1 },
  ];
  const trendSeries = TREND_LINES.map(({ title, width }) => ({
    past: chart.addSeries(LineSeries, { ...lineOptions, lineWidth: width, lineStyle: LineStyle.Solid }),
    future: chart.addSeries(LineSeries, { ...lineOptions, lineWidth: width, lineStyle: LineStyle.LargeDashed, lastValueVisible: true, title }),
  }));
  let trend = null;
  // 선을 긋는 데 쓴 고점·저점: 저항선·지지선의 과거 선 위에 점으로 찍는다
  const pivotMarkers = [createSeriesMarkers(trendSeries[0].past, []), createSeriesMarkers(trendSeries[1].past, [])];

  const drawTrend = () => {
    TREND_LINES.forEach(({ key }, i) => {
      const { past, future } = trendSeries[i];
      const color = key === "resistance" ? colors.up : key === "support" ? colors.down : `${colors.foreground}80`;
      past.applyOptions({ color });
      future.applyOptions({ color: `${color.slice(0, 7)}99` });
      // 선이 시작되기 전(첫 고점·저점 이전)은 null이라 그리지 않는다
      const data = trend ? trend.dates.flatMap((time, j) => (trend[key][j] === null ? [] : [{ time, value: trend[key][j] }])) : [];
      const split = trend ? trend.dates[trend.split] : null;
      past.setData(data.filter((d) => d.time <= split));
      future.setData(data.filter((d) => d.time >= split));
    });
    ["highs", "lows"].forEach((side, i) => {
      const color = side === "highs" ? colors.up : colors.down;
      pivotMarkers[i].setMarkers(
        (trend?.pivots[side] ?? []).map((p) => ({
          time: p.date,
          position: "atPriceMiddle",
          price: p.price,
          shape: "circle",
          size: p.touch ? 1 : 0.8,
          // 선에 닿은 점은 진하게, 떨어진 점은 연하게
          color: p.touch ? color : `${color.slice(0, 7)}73`,
        })),
      );
    });
  };

  // ----- 보조 지표: 가격 위(이동평균·볼린저·매물대)와 아래 보조 차트(RSI·MACD) -----
  let indicators = {};
  let indicatorSeries = [];
  let profileLines = [];
  const PANE_HEIGHT = 120;
  const baseHeight = container.clientHeight || 440;
  /** 지표 배열(봉과 같은 길이, 앞부분 null)을 선 데이터로 */
  // 일봉이 바뀐 직후 지표 배열이 아직 예전 길이일 수 있어, 없는 봉은 건너뛴다
  const toLine = (values) => values.flatMap((value, i) => (value === null || !candles[i] ? [] : [{ time: candles[i].date, value }]));

  const drawIndicators = () => {
    indicatorSeries.forEach((s) => chart.removeSeries(s));
    indicatorSeries = [];
    profileLines.forEach((line) => candleSeries.removePriceLine(line));
    profileLines = [];
    const line = (data, options, pane = 0) => {
      const s = chart.addSeries(LineSeries, { ...lineOptions, lineWidth: 1, ...options }, pane);
      s.setData(toLine(data));
      indicatorSeries.push(s);
      return s;
    };

    for (const [n, values] of Object.entries(indicators.ma ?? {})) line(values, { color: MA_COLORS[n], lineWidth: n === "20" ? 2 : 1 });
    if (indicators.bollinger) {
      const { upper, middle, lower } = indicators.bollinger;
      line(upper, { color: `${colors.foreground}73`, lineStyle: LineStyle.Solid });
      line(middle, { color: `${colors.foreground}4d`, lineStyle: LineStyle.Dashed });
      line(lower, { color: `${colors.foreground}73`, lineStyle: LineStyle.Solid });
    }
    for (const zone of indicators.profile ?? []) {
      profileLines.push(
        candleSeries.createPriceLine({ price: zone.price, color: `${colors.accent}b3`, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: zone.label }),
      );
    }

    let pane = 1;
    if (indicators.rsi) {
      const s = line(indicators.rsi, { color: MA_COLORS[20], lineWidth: 2, lastValueVisible: true, title: "RSI", priceFormat: { type: "price", precision: 0, minMove: 1 } }, pane);
      for (const level of [70, 30]) s.createPriceLine({ price: level, color: `${colors.foreground}66`, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
      pane++;
    }
    if (indicators.macd) {
      const { macd, signal, histogram } = indicators.macd;
      const hist = chart.addSeries(HistogramSeries, { lastValueVisible: false, priceLineVisible: false }, pane);
      hist.setData(histogram.flatMap((value, i) => (value === null || !candles[i] ? [] : [{ time: candles[i].date, value, color: `${value >= 0 ? colors.up : colors.down}80` }])));
      indicatorSeries.push(hist);
      line(macd, { color: colors.accent, lineWidth: 2, lastValueVisible: true, title: "MACD" }, pane);
      line(signal, { color: MA_COLORS[5], lastValueVisible: true, title: "시그널" }, pane);
      pane++;
    }
    // 빈 보조 차트를 지우고, 보조 차트 수만큼 차트 높이를 늘린다
    while (chart.panes().length > pane) chart.removePane(chart.panes().length - 1);
    container.style.height = `${baseHeight + (pane - 1) * PANE_HEIGHT}px`;
    // 높이는 비율로 나눠야 차트 크기가 바뀐 뒤에도 유지된다
    chart.panes().forEach((p, i) => p.setStretchFactor(i === 0 ? baseHeight / PANE_HEIGHT : 1));
    setData();
  };

  const markerPlugin = createSeriesMarkers(candleSeries, []);
  let markers = [];
  let selected = null;

  const setData = () => {
    candleSeries.setData(candles.map(({ date, open, high, low, close }) => ({ time: date, open, high, low, close })));
    volumeSeries.setData(
      candles.map((c, i) => ({
        time: c.date,
        value: c.volume,
        // 토큰 색(#rrggbb)에 투명도 35%(59)를 붙인다. 거래량 급증일은 진하게(d9)
        color: `${i > 0 && c.close < candles[i - 1].close ? colors.down : colors.up}${indicators.spikes?.has(i) ? "d9" : "59"}`,
      })),
    );
  };

  let trades = []; // 매매 복기: { date, type: "buy" | "sell", source }

  const drawMarkers = () => {
    const news = markers.map((m) => {
      const isSelected = m.date === selected;
      const base = m.kind === "up" ? colors.up : m.kind === "down" ? colors.down : colors.accent;
      return {
        time: m.date,
        position: m.kind === "down" ? "belowBar" : "aboveBar",
        shape: m.kind === "up" ? "arrowUp" : m.kind === "down" ? "arrowDown" : "circle",
        color: isSelected ? colors.foreground : base,
        size: m.kind === "flat" ? 0.5 : isSelected ? 1.6 : 1.1,
        // 글자는 캔들과 겹쳐 읽기 어려워 표시하지 않는다 (뉴스 수는 아래 목록·뉴스 패널에서 확인)
        text: "",
      };
    });
    // 내 매매: 매수는 봉 아래 "매수", 매도는 봉 위 "매도" (뉴스 표시와 구분되는 색)
    const mine = trades.map((t) => ({
      time: t.date,
      position: t.type === "buy" ? "belowBar" : "aboveBar",
      shape: "square",
      color: t.type === "buy" ? "#f59e0b" : "#a855f7",
      size: 0.9,
      text: t.type === "buy" ? "매수" : "매도",
    }));
    markerPlugin.setMarkers([...news, ...mine].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0)));
  };

  chart.subscribeClick((param) => {
    if (param.time !== undefined) onSelectDate(timeToDate(param.time));
  });

  const applyTheme = () => {
    colors = palette(container);
    chart.applyOptions({
      layout: { textColor: colors.text },
      grid: { vertLines: { visible: false }, horzLines: { color: colors.grid } },
      crosshair: {
        vertLine: { color: colors.crosshair, labelBackgroundColor: colors.crosshair },
        horzLine: { color: colors.crosshair, labelBackgroundColor: colors.crosshair },
      },
    });
    candleSeries.applyOptions(candleColors(colors));
    setData();
    drawMarkers();
    drawForecast();
    drawTrend();
    drawIndicators();
  };
  window.addEventListener("themechange", applyTheme);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

  setData();
  let currentRange = "3M";

  return {
    setMarkers(next) {
      markers = next;
      drawMarkers();
    },
    /** 내 매수·매도 표시. 차트 기간 안의 거래일만 넘긴다 */
    setTrades(next) {
      trades = next;
      drawMarkers();
    },
    /** 일봉 배열이 (같은 배열 안에서) 바뀌었을 때 다시 그린다. 보던 범위는 유지한다 */
    refresh() {
      drawIndicators();
      drawMarkers();
      syncScroller();
    },
    /** 날짜를 강조하고, 보이는 범위 밖이면 그 날짜가 보이도록 옮긴다 */
    setSelected(date) {
      selected = date;
      drawMarkers();
      const index = candles.findIndex((c) => c.date === date);
      const visible = chart.timeScale().getVisibleLogicalRange();
      if (index < 0 || !visible || (index >= visible.from && index <= visible.to)) return;
      const width = visible.to - visible.from;
      const from = Math.max(0, Math.min(index - width / 2, candles.length - width));
      chart.timeScale().setVisibleLogicalRange({ from, to: from + width });
    },
    /**
     * 예측선을 그리거나 지운다(null). dates[0]은 마지막 봉과 같은 날짜.
     * @param {null | { dates: string[], center: number[], bands: { level: number, lower: number[], upper: number[] }[] }} next
     *   bands는 안쪽(좁은) 범위부터 최대 3개
     */
    setForecast(next) {
      forecast = next;
      drawForecast();
      this.updateFuture();
    },
    /**
     * 추세선을 그리거나 지운다(null). dates[split]이 마지막 봉, 그 뒤는 미래 날짜.
     * @param {null | { dates: string[], split: number, resistance: number[], support: number[], center: number[] }} next
     */
    setTrend(next) {
      trend = next;
      drawTrend();
      this.updateFuture();
    },
    /**
     * 보조 지표를 그린다. 없는 항목은 지운다. 배열은 봉과 같은 길이(앞부분 null).
     * @param {{ ma?: Record<number, (number|null)[]>, bollinger?: { upper, middle, lower }, rsi?: (number|null)[],
     *           macd?: { macd, signal, histogram }, profile?: { price: number, label: string }[], spikes?: Set<number> }} next
     */
    setIndicators(next) {
      indicators = next;
      drawIndicators();
    },
    /** 예측선·추세선 중 더 멀리 가는 쪽까지 보이도록 미래 칸을 맞춘다 */
    updateFuture() {
      const next = Math.max(forecast ? forecast.dates.length - 1 : 0, trend ? trend.dates.length - 1 - trend.split : 0);
      // 미래 칸 수가 그대로면 보던 범위를 건드리지 않는다 (실시간 갱신 때 화면이 튀지 않게)
      if (next === extraBars) return;
      extraBars = next;
      this.setRange(currentRange);
    },
    setRange(range) {
      currentRange = range;
      const bars = Math.min(RANGE_BARS[range], candles.length);
      // 최신 봉(예측선이 있으면 그 끝)이 오른쪽 끝에 오도록 맞춘다
      const apply = () => {
        const right = candles.length + extraBars;
        chart.timeScale().setVisibleLogicalRange({ from: right - bars - extraBars - 0.5, to: right - 0.5 });
        syncScroller();
      };
      apply();
      // 처음 그릴 때는 크기가 정해진 다음 프레임에 다시 맞춘다
      requestAnimationFrame(() => requestAnimationFrame(apply));
    },
  };
}
