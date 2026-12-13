// 화면(DOM)을 바꾸는 함수 모음. 데이터 처리는 하지 않고 "보여주기"만 담당한다.

// ---------- 공통 도우미 ----------

// id로 요소를 찾는 짧은 도우미 함수
function byId(id) {
  return document.getElementById(id);
}

// 요소를 만들고 클래스와 글자를 넣어주는 도우미 (textContent 사용으로 안전)
function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;       // 클래스가 있으면 지정
  if (text !== undefined) element.textContent = text;  // 글자가 있으면 지정
  return element;
}

// 요소 안을 모두 비우는 도우미
function clearElement(element) {
  element.innerHTML = "";
}

// 값이 없을 때 "-"를 보여주는 도우미
function orDash(value, suffix = "") {
  return value === null || value === undefined ? "-" : `${value}${suffix}`;
}

// 숫자를 반올림해 "n°" 형태 문자열로 바꾸는 함수
function formatTemperature(value) {
  return value === null || value === undefined ? "-" : `${Math.round(value)}°`;
}

// ---------- 안내 메시지 ----------

// 안내 메시지를 보여주는 함수
// kind: "loading"(돌아가는 표시) / "error"(빨간색) / "info"(파란색) / 생략(노란색)
function showMessage(text, kind = "") {
  const box = byId("message");
  box.textContent = text;
  box.className = `message ${kind}`.trim();
  box.hidden = false;
}

// ---------- 애니메이션 도우미 ----------

// 움직임 줄이기 설정을 켠 사용자인지 확인하는 함수
function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// 숫자가 이전 값에서 목표 값까지 부드럽게 올라가거나 내려가는 효과 (format: 숫자 → 글자)
function animateNumber(element, to, format, duration = 900) {
  if (to === null || to === undefined || isNaN(to)) { element.textContent = format(to); return; }
  const from = Number(element.dataset.value ?? to - Math.sign(to || 1) * Math.min(Math.abs(to), 15));
  element.dataset.value = to;
  if (prefersReducedMotion()) { element.textContent = format(to); return; }
  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);                 // 끝에서 천천히 멈춘다
    element.textContent = format(from + (to - from) * eased);
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// 0 ~ 1 사이 무작위 수를 min ~ max 범위로 바꾸는 함수
function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

// 무작위 CSS 변수를 가진 장면 조각(span)을 count 개 만드는 함수
function createSceneParts(className, count, makeVars) {
  return Array.from({ length: count }, (_, i) => {
    const part = createElement("span", className);
    Object.entries(makeVars(i)).forEach(([name, value]) => part.style.setProperty(name, value));
    return part;
  });
}

// 구름 count 개를 만드는 함수 (투명도 opacity)
function createClouds(count, opacity) {
  return createSceneParts("scene-cloud", count, (i) => ({
    "--top": `${randomBetween(-5, 55)}%`, "--w": `${randomBetween(120, 240)}px`, "--o": String(opacity * randomBetween(0.6, 1)),
    "--dur": `${randomBetween(38, 70)}s`, "--delay": `${-randomBetween(0, 60)}s`
  }));
}

// 날씨 테마에 맞는 움직이는 배경 장면을 대표 카드 뒤에 그리는 함수
// 새 날씨 장면을 추가하려면 아래 목록에 한 줄 추가
const WEATHER_SCENES = {
  "theme-clear":  () => [createElement("span", "scene-rays"), createElement("span", "scene-sun"), ...createClouds(2, 0.35)],
  "theme-cloudy": () => createClouds(6, 0.5),
  "theme-rain":   () => [...createClouds(3, 0.3), ...createRain(70)],
  "theme-storm":  () => [...createClouds(4, 0.25), ...createRain(110), createElement("span", "scene-flash")],
  "theme-snow":   () => [...createClouds(2, 0.35), ...createSceneParts("scene-flake", 60, () => ({
    "--x": `${randomBetween(0, 100)}%`, "--size": `${randomBetween(3, 8)}px`, "--dur": `${randomBetween(6, 13)}s`, "--delay": `${-randomBetween(0, 13)}s`
  }))],
  "theme-fog":    () => createSceneParts("scene-fog", 4, (i) => ({ "--top": `${10 + i * 22}%`, "--dur": `${randomBetween(9, 16)}s` })),
  "theme-night":  () => [createElement("span", "scene-moon"), createElement("span", "scene-shooting"), ...createSceneParts("scene-star", 45, () => ({
    "--x": `${randomBetween(0, 100)}%`, "--y": `${randomBetween(0, 85)}%`, "--size": `${randomBetween(1.5, 3.5)}px`,
    "--dur": `${randomBetween(2, 5)}s`, "--delay": `${-randomBetween(0, 5)}s`
  }))]
};

// 빗줄기 count 개를 만드는 함수
function createRain(count) {
  return createSceneParts("scene-drop", count, () => ({
    "--x": `${randomBetween(0, 110)}%`, "--len": `${randomBetween(14, 26)}px`,
    "--dur": `${randomBetween(0.55, 1)}s`, "--delay": `${-randomBetween(0, 1)}s`
  }));
}

// 장면을 그리는 함수 (같은 테마면 다시 그리지 않아 움직임이 끊기지 않는다)
function renderWeatherScene(theme) {
  const scene = byId("weather-scene");
  if (scene.dataset.theme === theme) return;
  scene.dataset.theme = theme;
  clearElement(scene);
  const build = WEATHER_SCENES[theme];
  if (build) build().forEach((part) => scene.appendChild(part));
}

// 안내 메시지를 숨기는 함수
function hideMessage() {
  byId("message").hidden = true;
}

// ---------- 대표 카드 ----------

// "2026-11-16T14:00" → "2026년 11월 16일 (월) 14:00 기준" 으로 바꾸는 함수
function formatObservedTime(timeText) {
  const [datePart, timePart] = timeText.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  return `${year}년 ${month}월 ${day}일 (${findWeekdayName(datePart)}) ${timePart} 기준`;
}

// 대표 카드(현재 날씨)를 채우는 함수
function renderHero(place, weather) {
  const current = weather.current;
  const today = weather.daily[0];
  const desc = findWeatherDescription(current.weatherCode);

  byId("observed-at").textContent = formatObservedTime(weather.observedAt);
  byId("place-name").textContent = place.name;
  byId("place-sub").textContent = place.description || "";
  byId("weather-icon").textContent = desc.icon;
  animateNumber(byId("temperature"), current.temperature, formatTemperature);   // 숫자가 올라가는 효과
  byId("weather-text").textContent = `${desc.text} · 체감 ${formatTemperature(current.feelsLike)}`;
  byId("today-range").textContent =
    `오늘 최고 ${formatTemperature(today.tempMax)} / 최저 ${formatTemperature(today.tempMin)}`;

  // 날씨에 맞는 배경 테마 적용 (기존 theme-* 클래스는 제거 후 새로 추가)
  const theme = findWeatherTheme(current.weatherCode, current.isDay);
  const hero = byId("hero");
  hero.className = `hero panel-hero ${theme}`;
  document.body.dataset.theme = theme;          // 페이지 배경 빛 번짐 색도 날씨에 맞춘다
  renderWeatherScene(theme);                    // 해·구름·비·눈·별 움직이는 배경
}

// 생활 조언 목록을 표시하는 함수
function renderAdvice(adviceTexts) {
  const list = byId("advice-list");
  clearElement(list);
  adviceTexts.forEach((text, i) => {
    const item = createElement("li", "", text);
    item.style.setProperty("--i", i);           // 차례로 나타나는 순서
    list.appendChild(item);
  });
}

// ---------- 세부 날씨 타일 ----------

// 풍향 각도(0~360)를 "북동" 같은 방위 이름으로 바꾸는 함수
function findWindDirectionName(degrees) {
  const names = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"];
  return names[Math.round(degrees / 45) % 8];
}

// 자외선 지수를 단계 이름으로 바꾸는 함수
function findUvLevel(uv) {
  if (uv < 3) return "낮음";
  if (uv < 6) return "보통";
  if (uv < 8) return "높음";
  if (uv < 11) return "매우 높음";
  return "위험";
}

// 가시거리(km)를 단계 이름으로 바꾸는 함수
function findVisibilityLevel(km) {
  if (km >= 10) return "매우 좋음";
  if (km >= 4) return "좋음";
  if (km >= 1) return "보통";
  return "나쁨";
}

// 타일에 들어갈 항목 목록을 만드는 함수. 항목을 추가/삭제하려면 이 목록만 고치면 된다.
function buildHighlightTiles(weather) {
  const c = weather.current;
  return [
    { label: "🌡️ 체감 온도", value: formatTemperature(c.feelsLike), note: `실제 ${formatTemperature(c.temperature)}` },
    { label: "☔ 강수확률", value: orDash(c.rainChance, "%"), note: "현재 시간대 기준" },
    { label: "💧 강수량", value: `${c.rainAmount} mm`, note: "지금 내리는 양" },
    { label: "💨 바람", value: `${c.windSpeed} m/s`, note: `${findWindDirectionName(c.windDirection)}풍 · 돌풍 ${c.windGust} m/s` },
    { label: "💦 습도", value: `${c.humidity}%`, note: c.humidity >= 70 ? "습한 편" : c.humidity <= 30 ? "건조한 편" : "쾌적한 편" },
    { label: "🕶️ 자외선", value: orDash(c.uvIndex === null ? null : Math.round(c.uvIndex * 10) / 10), note: c.uvIndex === null ? "" : findUvLevel(c.uvIndex) },
    { label: "☁️ 구름량", value: `${c.cloudCover}%`, note: c.cloudCover < 25 ? "맑은 하늘" : c.cloudCover < 75 ? "구름 많음" : "흐린 하늘" },
    { label: "👁️ 가시거리", value: `${Math.round(c.visibilityKm * 10) / 10} km`, note: findVisibilityLevel(c.visibilityKm) },
    { label: "🧭 기압", value: `${Math.round(c.pressure)} hPa`, note: c.pressure >= 1013 ? "평균 이상" : "평균 이하" }
  ];
}

// 세부 날씨 타일을 화면에 그리는 함수
function renderHighlights(weather) {
  const grid = byId("highlight-grid");
  clearElement(grid);
  buildHighlightTiles(weather).forEach((tile, i) => {
    const box = createElement("div", "tile");
    box.style.setProperty("--i", i);
    box.appendChild(createElement("div", "tile-label", tile.label));
    box.appendChild(createElement("div", "tile-value", tile.value));
    box.appendChild(createElement("div", "tile-note", tile.note));
    grid.appendChild(box);
  });
}

// ---------- 기온/강수 그래프 (SVG) ----------

// SVG 요소를 만드는 도우미
function createSvgElement(tagName, attributes) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tagName);
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
  return element;
}

// 시간대별 기온 선 + 강수확률 막대 그래프를 그리는 함수
function renderTemperatureChart(hourlyList) {
  const box = byId("chart-box");
  clearElement(box);

  // 그래프 크기와 여백
  const width = 960, height = 240;
  const padLeft = 30, padRight = 30, padTop = 30, padBottom = 40;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  // 기온 최소/최대로 세로 범위를 정한다
  const temps = hourlyList.map((h) => h.temperature);
  const minTemp = Math.min(...temps) - 1;
  const maxTemp = Math.max(...temps) + 1;

  // 시간 순번 → 가로 위치 / 기온 → 세로 위치 변환 함수
  const stepWidth = plotWidth / (hourlyList.length - 1);
  const xOf = (i) => padLeft + i * stepWidth;
  const yOf = (t) => padTop + plotHeight * (1 - (t - minTemp) / (maxTemp - minTemp || 1));

  const svg = createSvgElement("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "시간대별 기온 그래프" });

  // 기온 선 아래를 채우는 그라데이션 정의
  const defs = createSvgElement("defs", {});
  const gradient = createSvgElement("linearGradient", { id: "temp-area-gradient", x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient.appendChild(createSvgElement("stop", { offset: "0%", "stop-color": "#f07a3c", "stop-opacity": 0.35 }));
  gradient.appendChild(createSvgElement("stop", { offset: "100%", "stop-color": "#f07a3c", "stop-opacity": 0 }));
  defs.appendChild(gradient);
  svg.appendChild(defs);

  // 1) 강수확률 막대 (아래쪽에 반투명 파란색, 아래에서 자라난다)
  hourlyList.forEach((hour, i) => {
    const barHeight = ((hour.rainChance ?? 0) / 100) * plotHeight * 0.6;
    const bar = createSvgElement("rect", {
      x: xOf(i) - 8, y: padTop + plotHeight - barHeight, width: 16, height: barHeight,
      rx: 3, fill: "#2a7de1", opacity: 0.35, class: "chart-bar"
    });
    bar.style.setProperty("--i", i);
    svg.appendChild(bar);
  });

  // 2) 기온 선 + 선 아래 채움 (선은 왼쪽부터 그려진다. pathLength=1 로 길이를 1로 맞춰 CSS 로 그린다)
  const points = hourlyList.map((h, i) => `${xOf(i)},${yOf(h.temperature)}`).join(" ");
  const bottom = padTop + plotHeight;
  svg.appendChild(createSvgElement("polygon", {
    points: `${xOf(0)},${bottom} ${points} ${xOf(hourlyList.length - 1)},${bottom}`, fill: "url(#temp-area-gradient)", class: "chart-area"
  }));
  svg.appendChild(createSvgElement("polyline", {
    points: points, fill: "none", stroke: "#f07a3c", "stroke-width": 3,
    "stroke-linejoin": "round", "stroke-linecap": "round", pathLength: 1, class: "chart-line"
  }));

  // 3) 점, 기온 숫자(3시간마다), 시간 라벨(3시간마다)
  hourlyList.forEach((hour, i) => {
    const dot = createSvgElement("circle", { cx: xOf(i), cy: yOf(hour.temperature), r: 3.5, fill: "#f07a3c", class: "chart-dot" });
    dot.style.setProperty("--i", i);
    svg.appendChild(dot);
    if (i % 3 === 0) {
      const tempLabel = createSvgElement("text", { x: xOf(i), y: yOf(hour.temperature) - 10, "text-anchor": "middle", class: "chart-temp-text" });
      tempLabel.style.setProperty("--i", i);
      tempLabel.textContent = formatTemperature(hour.temperature);
      svg.appendChild(tempLabel);

      const timeLabel = createSvgElement("text", { x: xOf(i), y: height - 14, "text-anchor": "middle", class: "chart-text" });
      timeLabel.textContent = `${hour.hour}시`;
      svg.appendChild(timeLabel);
    }
  });

  box.appendChild(svg);
}

// ---------- 시간대별 예보 ----------

// 시간대별 예보 목록을 채우는 함수
function renderHourlyForecast(hourlyList) {
  const list = byId("hourly-list");
  clearElement(list);
  hourlyList.forEach((hour, i) => {
    const desc = findWeatherDescription(hour.weatherCode);
    const item = createElement("li", i === 0 ? "now" : "");
    item.style.setProperty("--i", i);
    item.appendChild(createElement("div", "h-time", i === 0 ? "지금" : `${hour.hour}시`));
    item.appendChild(createElement("div", "h-icon", desc.icon));
    item.appendChild(createElement("div", "h-temp", formatTemperature(hour.temperature)));
    item.appendChild(createElement("div", "h-rain", `💧${orDash(hour.rainChance, "%")}`));
    item.appendChild(createElement("div", "h-wind", `${hour.windSpeed} m/s`));
    list.appendChild(item);
  });
}

// ---------- 7일 예보 ----------

// 7일 예보 목록을 채우는 함수
function renderDailyForecast(dailyList) {
  const list = byId("daily-list");
  clearElement(list);

  // 전체 기간의 최저/최고 기온 (기온 막대의 기준 범위)
  const weekMin = Math.min(...dailyList.map((d) => d.tempMin));
  const weekMax = Math.max(...dailyList.map((d) => d.tempMax));
  const span = weekMax - weekMin || 1;

  dailyList.forEach((day, i) => {
    const desc = findWeatherDescription(day.weatherCode);
    const item = createElement("li");
    item.style.setProperty("--i", i);
    item.appendChild(createElement("span", "d-day", i === 0 ? "오늘" : `${day.weekday}요일`));
    item.appendChild(createElement("span", "d-icon", desc.icon));
    item.appendChild(createElement("span", "d-text", desc.text));
    item.appendChild(createElement("span", "d-rain", `💧${orDash(day.rainChanceMax, "%")}`));

    // 최저 ~ 최고 기온 막대
    const range = createElement("span", "d-range");
    range.appendChild(createElement("span", "", formatTemperature(day.tempMin)));
    const bar = createElement("span", "range-bar");
    const fill = createElement("span", "range-fill");
    fill.style.left = `${((day.tempMin - weekMin) / span) * 100}%`;
    fill.style.right = `${((weekMax - day.tempMax) / span) * 100}%`;
    fill.style.setProperty("--i", i);
    bar.appendChild(fill);
    range.appendChild(bar);
    range.appendChild(createElement("span", "", formatTemperature(day.tempMax)));
    item.appendChild(range);

    list.appendChild(item);
  });
}

// ---------- 대기질 ----------

// 미국 AQI 값을 단계 이름으로 바꾸는 함수
function findAirQualityLevel(aqi) {
  if (aqi <= 50) return "좋음";
  if (aqi <= 100) return "보통";
  if (aqi <= 150) return "민감군 나쁨";
  if (aqi <= 200) return "나쁨";
  if (aqi <= 300) return "매우 나쁨";
  return "위험";
}

// 대기질 패널을 채우는 함수 (air가 null이면 안내 문구)
function renderAirQuality(air) {
  const box = byId("air-box");
  clearElement(box);
  if (!air || air.aqi === null || air.aqi === undefined) {
    box.appendChild(createElement("p", "tile-note", APP_CONFIG.messages.airUnavailable));
    return;
  }
  // 대표 지수와 단계
  const main = createElement("div", "air-main");
  const value = createElement("span", "air-value", "0");
  animateNumber(value, air.aqi, (n) => String(Math.round(n)));     // 숫자가 올라가는 효과
  main.appendChild(value);
  main.appendChild(createElement("span", "air-label", findAirQualityLevel(air.aqi)));
  box.appendChild(main);

  // 단계 막대와 현재 위치 표시 (500을 최대로 보고, 300 이상은 끝에 표시)
  const bar = createElement("div", "air-bar");
  const marker = createElement("span", "air-marker");
  marker.style.left = "-3px";                                       // 왼쪽 끝에서 출발해 미끄러져 간다
  bar.appendChild(marker);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    marker.style.left = `calc(${Math.min(air.aqi, 300) / 300 * 100}% - 3px)`;
  }));
  box.appendChild(bar);

  // 세부 오염물질 수치
  const items = createElement("div", "air-items");
  [
    { label: "초미세먼지 PM2.5", value: `${air.pm25} ㎍/㎥` },
    { label: "미세먼지 PM10", value: `${air.pm10} ㎍/㎥` },
    { label: "오존 O₃", value: `${air.ozone} ㎍/㎥` },
    { label: "이산화질소 NO₂", value: `${air.nitrogenDioxide} ㎍/㎥` }
  ].forEach((entry) => {
    const tile = createElement("div", "tile");
    tile.appendChild(createElement("div", "tile-label", entry.label));
    tile.appendChild(createElement("div", "tile-value", entry.value));
    items.appendChild(tile);
  });
  box.appendChild(items);
}

// ---------- 일출 일몰 ----------

// "HH:MM" 두 개 사이의 낮 길이를 "n시간 m분" 으로 계산하는 함수
function formatDaylength(sunrise, sunset) {
  const toMinutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
  const diff = toMinutes(sunset) - toMinutes(sunrise);
  return `낮 길이 ${Math.floor(diff / 60)}시간 ${diff % 60}분`;
}

// "HH:MM" → 하루 중 몇 분째인지 계산하는 함수
function toMinutesOfDay(text) {
  return Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
}

// 해가 지나가는 반원 궤도 그림을 만드는 함수 (nowText: 현재 시각 "HH:MM", 해가 지금 어디쯤인지 표시)
function createSunArc(sunrise, sunset, nowText) {
  const start = toMinutesOfDay(sunrise), end = toMinutesOfDay(sunset), now = toMinutesOfDay(nowText);
  const progress = Math.max(0, Math.min(1, (now - start) / (end - start || 1)));   // 0(일출) ~ 1(일몰)
  const width = 200, height = 80, radius = 90, cx = 100, cy = 85;
  const pathText = `M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`;
  const angle = Math.PI * (1 - progress);                                          // 왼쪽(π) → 오른쪽(0)
  const svg = createSvgElement("svg", { viewBox: `0 0 ${width} ${height + 10}`, "aria-hidden": "true" });
  svg.appendChild(createSvgElement("path", { d: pathText, class: "sun-arc-path" }));
  if (progress > 0) {
    // 지나온 궤도만 색칠: 진행한 만큼의 호를 따로 그린다
    const endX = cx + radius * Math.cos(angle), endY = cy - radius * Math.sin(angle);
    svg.appendChild(createSvgElement("path", { d: `M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${endX} ${endY}`, class: "sun-arc-done", pathLength: 1 }));
  }
  if (progress > 0 && progress < 1) {
    svg.appendChild(createSvgElement("circle", { cx: cx + radius * Math.cos(angle), cy: cy - radius * Math.sin(angle), r: 8, class: "sun-ball" }));
  }
  const arc = createElement("div", "sun-arc");
  arc.appendChild(svg);
  return arc;
}

// 일출/일몰 패널을 채우는 함수 (nowText: 그 장소의 현재 시각 "HH:MM")
function renderSunTimes(today, nowText) {
  const box = byId("sun-box");
  clearElement(box);
  if (nowText) box.appendChild(createSunArc(today.sunrise, today.sunset, nowText));
  const row = createElement("div", "sun-row");
  [
    { label: "🌅 일출", time: today.sunrise },
    { label: "🌇 일몰", time: today.sunset }
  ].forEach((entry) => {
    const cell = createElement("div");
    cell.appendChild(createElement("div", "sun-time", entry.time));
    cell.appendChild(createElement("div", "sun-label", entry.label));
    row.appendChild(cell);
  });
  box.appendChild(row);
  box.appendChild(createElement("p", "sun-length", formatDaylength(today.sunrise, today.sunset)));
}

// ---------- 출처 / 대시보드 표시 ----------

// 데이터 출처 문구를 표시하는 함수
function renderSource(sourceName) {
  byId("source").textContent = `날씨 데이터 출처: ${sourceName} · 대기질은 미국 AQI 기준`;
}

// 대시보드 전체를 보이게 하는 함수 (새로 그릴 때마다 카드가 떠오르는 효과를 다시 재생)
function showDashboard() {
  const dashboard = byId("dashboard");
  dashboard.hidden = false;
  dashboard.classList.remove("animate");
  void dashboard.offsetWidth;                   // 브라우저가 변경을 반영하게 해 애니메이션을 처음부터 다시 시작
  dashboard.classList.add("animate");
}

// ---------- 검색 / 최근 검색 ----------

// 검색 결과 후보 목록을 보여주는 함수 (항목 클릭 시 onSelect 호출)
function renderSearchResults(places, onSelect) {
  const list = byId("search-results");
  clearElement(list);
  places.forEach((place, i) => {
    const item = createElement("li", "", place.name + " ");
    item.style.animation = `slide-in 0.3s ${i * 40}ms both`;
    item.appendChild(createElement("small", "", place.description)); // 지역 설명(동명 지역 구분용)
    item.addEventListener("click", () => onSelect(place));
    list.appendChild(item);
  });
  list.hidden = places.length === 0;
}

// 검색 결과 목록을 숨기는 함수
function hideSearchResults() {
  byId("search-results").hidden = true;
}

// 최근 검색 장소 칩을 그리는 함수
function renderRecentPlaces(places, onSelect) {
  const list = byId("recent-list");
  clearElement(list);
  places.forEach((place) => {
    const chip = createElement("button", "chip", place.name);
    chip.type = "button";
    chip.addEventListener("click", () => onSelect(place));
    list.appendChild(chip);
  });
  byId("recent-box").hidden = places.length === 0;
}
