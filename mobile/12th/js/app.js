/*
 * 화면 동작
 *   왼쪽(#content): 정류장 도착 정보 / 검색 결과 / 버스 위치
 *   오른쪽(#side) : 주변 정류장과 지도
 */
(function () {
  "use strict";

  const CFG = window.BUS_CONFIG || {};
  const API = window.BusAPI;
  const MAP = window.BusMap;
  const REFRESH_SEC = Math.max(30, Number(CFG.REFRESH_SECONDS) || 60);
  const FEATURED = (CFG.FEATURED_STATIONS || []).filter((s) => s && s.id);
  const FAV_KEY = "gbusmap.favorites";
  const LAST_KEY = "gbusmap.lastStation";
  const POS_KEY = "gbusmap.stationPos";
  const NEARBY_COUNT = 5;

  const $ = (sel) => document.querySelector(sel);
  const els = {
    form: $("#searchForm"), keyword: $("#keyword"), favorites: $("#favorites"),
    content: $("#content"), notice: $("#notice"), home: $("#homeLink"),
    side: $("#side"), sideTitle: $("#sideTitle"), sideList: $("#sideList"),
    nearMe: $("#nearMeBtn"), area: $("#areaBtn"),
  };

  let mainToken = 0;           // 화면이 바뀌면 늦게 온 응답은 버린다
  let sideToken = 0;
  let refresh = null;          // 지금 화면을 다시 받는 함수
  let nextRefreshAt = 0;
  let fetchedAt = 0;

  /* ---------------- 도우미 ---------------- */
  function el(tag, cls, ...children) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.append(...children.filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
    return node;
  }
  function button(cls, onClick, ...children) {
    const b = el("button", cls, ...children);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 못 해도 동작 */ }
  }
  function notify(message) {
    els.notice.textContent = message || "";
    els.notice.hidden = !message;
  }
  const empty = (text) => el("p", "empty", text);
  const card = (...children) => el("div", "card", ...children);
  const tag = (text, tone) => (text ? el("span", `tag ${tone || ""}`, text) : null);
  const tagRow = (...tags) => el("span", "tags", ...tags);
  const badge = (route) => el("span", `route-no g-${route.type.group}`, route.name);
  const stationNumber = (s) => (s.number && s.number !== "00000" ? `정류장 번호 ${s.number}` : "");
  const stoppable = (list) => list.filter((s) => !s.name.includes("(미정차)"));   // 버스가 서지 않는 곳은 뺀다
  const timeNow = () => `${new Date().toLocaleTimeString("ko-KR")} 기준`;

  function newView() {
    mainToken += 1;
    refresh = null;
    nextRefreshAt = 0;
    notify("");
    MAP.showBuses([], "etc", "");
    return mainToken;
  }
  const schedule = () => { nextRefreshAt = Date.now() + REFRESH_SEC * 1000; };

  /* ---------------- 즐겨찾기 ---------------- */
  function renderFavorites() {
    const favs = read(FAV_KEY, []);
    const list = favs.length ? favs : FEATURED;
    els.favorites.replaceChildren(
      el("span", "", favs.length ? "★ 즐겨찾기" : "바로가기"),
      ...list.map((s) => button("fav-chip", () => openStation({ id: s.id }), s.name))
    );
  }

  /* ---------------- 정류장 목록 ---------------- */
  function stationRow(s) {
    const sub = [stationNumber(s), s.region].filter(Boolean).join(" · ");
    return el("li", "", button("row", () => openStation(s),
      el("span", "row-icon", "🚏"),
      el("span", "row-main", el("b", "", s.name), el("small", "", sub)),
      Number.isFinite(s.distance) ? el("span", "dist", `${s.distance}m`) : null));
  }

  /* ---------------- 오른쪽 카드: 주변 정류장 ---------------- */
  function setSide(title, showAreaButton = true) {
    sideToken += 1;
    els.sideTitle.textContent = title;
    els.area.hidden = !showAreaButton || !MAP.available;
    els.sideList.replaceChildren();
    return sideToken;
  }

  async function showNearby(point, title, excludeId) {
    const my = setSide(title);
    els.sideList.replaceChildren(empty("주변 정류장을 찾는 중이에요…"));
    try {
      const list = stoppable(await API.stationsAround(point.lat, point.lng))
        .filter((s) => s.id !== excludeId)
        .sort((a, b) => a.distance - b.distance);
      if (my !== sideToken) return;
      MAP.showStations(list, openStation);
      if (!list.length) { els.sideList.replaceChildren(empty("주변에 정류장이 없어요.")); return; }
      const ul = el("ul", "list", ...list.slice(0, NEARBY_COUNT).map(stationRow));
      const rest = list.slice(NEARBY_COUNT);
      const more = rest.length ? button("more-btn", () => {
        ul.append(...rest.map(stationRow));
        more.remove();
      }, `${rest.length}곳 더 보기`) : null;
      els.sideList.replaceChildren(ul, more || "");
    } catch (e) {
      if (my === sideToken) els.sideList.replaceChildren(empty(e.message));
    }
  }

  /* ---------------- 검색 결과 ---------------- */
  async function showSearch(keyword) {
    const my = newView();
    const title = `'${keyword}' 검색 결과`;
    els.content.replaceChildren(card(el("h2", "", title), empty("불러오는 중이에요…")));
    try {
      const list = stoppable(await API.searchStations(keyword));
      if (my !== mainToken) return;
      els.content.replaceChildren(card(
        el("h2", "", `${title} ${list.length}곳`),
        list.length ? el("ul", "list", ...list.map(stationRow)) : empty("찾은 정류장이 없어요. 다른 이름으로 검색해 보세요.")
      ));
      setSide("검색한 정류장 지도");
      MAP.select(null);
      MAP.showStations(list, openStation);
      MAP.fit(list);
    } catch (e) {
      if (my === mainToken) els.content.replaceChildren(card(el("h2", "", title), empty(e.message)));
    }
  }

  /* ---------------- 정류장: 도착 정보 ---------------- */
  function etaText(sec) {
    const left = Math.max(0, Math.round(sec - (Date.now() - fetchedAt) / 1000));
    if (left <= 60) return "곧 도착";
    return `${Math.floor(left / 60)}분 ${String(left % 60).padStart(2, "0")}초`;
  }
  const crowdTone = (crowd) => (crowd === "여유" ? "good" : crowd === "보통" ? "warn" : "bad");
  const busTags = (bus) => [
    tag(bus.crowded, crowdTone(bus.crowded)),
    bus.seats > 0 ? tag(`빈자리 ${bus.seats}`, "good") : null,
    bus.lowFloor ? tag("저상버스") : null,
  ];

  function busBox(bus, index) {
    const eta = el("span", `eta${bus.sec <= 300 ? " is-soon" : ""}`, etaText(bus.sec));
    eta.dataset.sec = bus.sec;
    return el("span", "bus",
      el("span", "order", index === 0 ? "이번 버스" : "다음 버스"),
      eta,
      tagRow(bus.stopsAway !== null ? tag(`${bus.stopsAway}정류장 전`) : null, ...busTags(bus)),
      bus.currentStop ? el("span", "now", `지금 위치: ${bus.currentStop}`) : null);
  }

  const routeTitle = (route) => el("span", "route-text",
    el("b", "", route.destination ? `${route.destination} 방면` : route.type.label),
    el("small", "", `${route.type.label}버스`));

  function arrivalCard(route, station) {
    return button(`card arrival g-${route.type.group}`, () => openRoute(route, station),
      el("span", "route-line", badge(route), routeTitle(route), el("span", "go", "버스 위치 ›")),
      el("span", "buses", ...route.buses.map(busBox)));
  }

  const quietButton = (route, station) =>
    button("quiet", () => openRoute(route, station), badge(route),
      route.stopped ? "운행 종료" : route.waiting ? "회차지 대기" : "도착 정보 없음");

  /* 지나는 노선 목록에 도착 정보를 합치고, 빨리 오는 순서로 */
  function mergeRoutes(routes, arrivals) {
    const byId = new Map(routes.map((r) => [r.id, { ...r, buses: [] }]));
    arrivals.forEach((a) => {
      const base = byId.get(a.id) || {};
      byId.set(a.id, { ...base, ...a, name: a.name || base.name, destination: a.destination || base.destination });
    });
    const first = (r) => (r.buses[0] ? r.buses[0].sec : Infinity);
    return [...byId.values()].sort((a, b) =>
      (first(a) === first(b) ? a.name.localeCompare(b.name, "ko", { numeric: true }) : first(a) - first(b)));
  }

  async function openStation(input) {
    const my = newView();
    let station = input;
    let routes = null;
    window.scrollTo({ top: 0 });
    els.content.replaceChildren(card(empty("정류장 정보를 불러오는 중이에요…")));

    try {
      if (!Number.isFinite(station.lat) || !station.name || station.number === undefined) {
        station = await API.stationInfo(station.id);
        if (my !== mainToken) return;
        if (!station) { els.content.replaceChildren(card(empty("정류장을 찾지 못했어요."))); return; }
      }
    } catch (e) {
      if (my === mainToken) els.content.replaceChildren(card(empty(e.message)));
      return;
    }
    write(LAST_KEY, station.id);
    MAP.select(station);
    MAP.focus(station);
    MAP.showStations([], openStation);
    if (Number.isFinite(station.lat)) showNearby(station, "주변 정류장", station.id);

    const star = button("pill-btn", () => {
      const favs = read(FAV_KEY, []);
      const rest = favs.filter((f) => f.id !== station.id);
      write(FAV_KEY, rest.length === favs.length ? [...favs, { id: station.id, name: station.name }] : rest);
      paintStar();
      renderFavorites();
    });
    const paintStar = () => {
      const on = read(FAV_KEY, []).some((f) => f.id === station.id);
      star.textContent = on ? "★ 즐겨찾기됨" : "☆ 즐겨찾기";
      star.classList.toggle("is-on", on);
    };
    paintStar();
    const updated = el("span", "updated");
    const arrivalBox = el("div", "main-col", card(empty("도착 정보를 불러오는 중이에요…")));
    const head = card(
      el("p", "label", "선택한 정류장"),
      el("h1", "", station.name),
      tagRow(tag(stationNumber(station)), tag(station.region)),
      el("div", "actions", star, button("pill-btn", () => load(), "↻ 새로고침"),
        button("pill-btn jump", () => els.side.scrollIntoView({ behavior: "smooth" }), "🚏 주변 정류장"), updated)
    );
    head.classList.add("station-head");
    els.content.replaceChildren(head, arrivalBox);

    async function load() {
      schedule();
      try {
        const [arrivals, via] = await Promise.all([
          API.arrivals(station.id),
          routes ? Promise.resolve(routes) : API.stationRoutes(station.id),
        ]);
        if (my !== mainToken) return;
        routes = via;
        fetchedAt = Date.now();
        notify("");
        updated.textContent = timeNow();
        const merged = mergeRoutes(routes, arrivals);
        const coming = merged.filter((r) => r.buses.length);
        const quiet = merged.filter((r) => !r.buses.length);
        arrivalBox.replaceChildren(
          el("h2", "section-title", `오고 있는 버스 · ${coming.length}개 노선`),
          ...(coming.length ? coming.map((r) => arrivalCard(r, station)) : [card(empty("지금 도착 예정인 버스가 없어요."))]),
          quiet.length ? card(
            el("h2", "section-title", `도착 정보가 없는 노선 · ${quiet.length}개`),
            el("div", "quiet-list", ...quiet.map((r) => quietButton(r, station)))
          ) : ""
        );
      } catch (e) {
        if (my !== mainToken) return;
        if (routes) notify(`${e.message} (지난 정보를 보여 드려요)`);
        else arrivalBox.replaceChildren(card(empty(e.message)));
      }
    }

    refresh = load;
    load();
  }

  /* ---------------- 버스 위치 ---------------- */
  /* 버스위치 API는 정류장 ID만 주므로 이름·좌표를 찾아 붙인다(한 번 찾은 것은 저장) */
  async function locate(buses) {
    const cache = read(POS_KEY, {});
    const missing = [...new Set(buses.map((b) => b.stationId))].filter((id) => !cache[id]);
    for (let i = 0; i < missing.length; i += 5) {
      await Promise.all(missing.slice(i, i + 5).map(async (id) => {
        try {
          const s = await API.stationInfo(id);
          if (s) cache[id] = { name: s.name, lat: s.lat, lng: s.lng };
        } catch (e) { /* 못 찾은 버스는 순번만 보여 준다 */ }
      }));
    }
    write(POS_KEY, cache);
    return buses.map((b) => {
      const p = cache[b.stationId] || {};
      return { ...b, stationName: p.name || "", lat: p.lat, lng: p.lng };
    });
  }

  /* 위에서부터 운행 순서: 아직 안 온 버스 → 내 정류장 → 지나간 버스 */
  function busTimeline(buses, route, station) {
    const order = route.order;
    const sorted = buses.slice().sort((a, b) => a.seq - b.seq);
    const item = (b) => {
      const gap = order === null || b.seq === null ? null : order - b.seq;
      const where = gap === null ? "" : gap > 0 ? `${gap}정류장 전` : gap === 0 ? "도착" : "지나감";
      return el("li", gap !== null && gap < 0 ? "passed" : "", button("row", () => {
        MAP.focus(b);
        els.side.scrollIntoView({ behavior: "smooth", block: "nearest" });
      },
        el("span", "row-main",
          el("b", "", b.stationName || `${b.seq}번째 정류장`),
          el("small", "", [b.plate, b.state].filter(Boolean).join(" · ")),
          tagRow(...busTags(b))),
        where ? el("span", "dist", where) : null));
    };
    const mine = order !== null ? el("li", "mine", el("span", "mine-label", `📍 내 정류장: ${station.name}`)) : null;
    const before = order === null ? sorted : sorted.filter((b) => b.seq <= order);
    const after = order === null ? [] : sorted.filter((b) => b.seq > order);
    return el("ol", `stops g-${route.type.group}`, ...before.map(item), mine, ...after.map(item));
  }

  function openRoute(route, station) {
    const my = newView();
    window.scrollTo({ top: 0 });
    const side = setSide("버스 위치 지도", false);
    MAP.showStations([], openStation);
    MAP.select(station);

    const updated = el("span", "updated");
    const body = el("div", "", empty("버스 위치를 불러오는 중이에요…"));
    const head = card(
      el("div", "route-line", badge(route), routeTitle(route)),
      el("div", "actions",
        button("pill-btn", () => openStation(station), "← 도착 정보"),
        button("pill-btn", () => load(), "↻ 새로고침"), updated)
    );
    els.content.replaceChildren(head, card(body));

    let loaded = false;
    async function load() {
      schedule();
      try {
        const buses = await locate(await API.busLocations(route.id));
        if (my !== mainToken) return;
        notify("");
        updated.textContent = timeNow();
        if (side === sideToken) {          // 오른쪽에서 주변 정류장을 새로 찾았으면 지도를 건드리지 않는다
          MAP.showBuses(buses, route.type.group, route.name);
          if (!loaded) MAP.fit([...buses, station]);
        }
        loaded = true;
        body.replaceChildren(
          el("h2", "section-title", `운행 중인 버스 · ${buses.length}대`),
          buses.length ? busTimeline(buses, route, station) : empty("지금 운행 중인 버스가 없어요.")
        );
      } catch (e) {
        if (my !== mainToken) return;
        if (loaded) notify(`${e.message} (지난 정보를 보여 드려요)`);
        else body.replaceChildren(empty(e.message));
      }
    }

    refresh = load;
    load();
  }

  /* ---------------- 시작과 이벤트 ---------------- */
  function showHome() {
    const start = read(LAST_KEY, null) || (read(FAV_KEY, [])[0] || FEATURED[0] || {}).id;
    if (start) { openStation({ id: start }); return; }
    newView();
    els.content.replaceChildren(card(el("h2", "", "정류장을 검색해 주세요"), empty("위 검색창에 정류장 이름이나 번호를 입력하세요.")));
    setSide("주변 정류장");
  }

  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    const keyword = els.keyword.value.trim();
    if (keyword) showSearch(keyword);
    else els.keyword.focus();
  });

  els.nearMe.addEventListener("click", () => {
    const my = setSide("내 주변 정류장");
    const fail = () => {
      if (my !== sideToken) return;
      els.sideList.replaceChildren(empty("위치를 가져오지 못했어요. 위치 권한을 허용하거나, 지도를 옮겨 '이 지도 위치에서 찾기'를 눌러 주세요."));
    };
    if (!navigator.geolocation) { fail(); return; }
    els.sideList.replaceChildren(empty("위치를 확인하는 중이에요…"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (my !== sideToken) return;
        const point = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        MAP.showMe(point);
        showNearby(point, "내 주변 정류장");
      },
      fail,
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  if (MAP.available) els.area.addEventListener("click", () => showNearby(MAP.center(), "지도 위치 주변 정류장"));

  els.home.addEventListener("click", (e) => { e.preventDefault(); showHome(); });

  setInterval(() => {
    if (document.hidden) return;               // 안 볼 때는 쉰다 — 호출 한도 절약
    els.content.querySelectorAll(".eta[data-sec]").forEach((node) => {
      node.textContent = etaText(Number(node.dataset.sec));
    });
    if (refresh && nextRefreshAt && Date.now() >= nextRefreshAt) refresh();
  }, 1000);

  renderFavorites();
  showHome();
})();
