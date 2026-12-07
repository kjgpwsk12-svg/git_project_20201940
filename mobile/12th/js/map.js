/* "주변 정류장" 카드의 지도(Leaflet). 지도를 못 불러와도 나머지 화면은 동작한다. */
(function () {
  "use strict";

  const DEFAULT_CENTER = [37.2661, 127.0003]; // 수원역
  const noop = () => {};

  if (!window.L) {
    document.getElementById("map").textContent = "지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.";
    window.BusMap = {
      available: false, center: () => null, showStations: noop, select: noop,
      showMe: noop, showBuses: noop, focus: noop, fit: noop,
    };
    return;
  }

  /* 페이지를 스크롤할 때 지도가 확대되지 않도록 휠 확대는 끈다(+/- 버튼 사용) */
  const map = L.map("map", { scrollWheelZoom: false }).setView(DEFAULT_CENTER, 16);

  /* openstreetmap.org 타일은 파일(file://)로 연 페이지의 요청을 막을 수 있어서, 그때는 openstreetmap.de를 쓴다 */
  L.tileLayer(
    location.protocol === "file:"
      ? "https://tile.openstreetmap.de/{z}/{x}/{y}.png"
      : "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    { maxZoom: 18, attribution: "&copy; OpenStreetMap contributors" }
  ).addTo(map);

  const stationLayer = L.layerGroup().addTo(map);
  const busLayer = L.layerGroup().addTo(map);
  let selected = null;
  let me = null;

  const hasPos = (p) => Boolean(p) && Number.isFinite(p.lat) && Number.isFinite(p.lng);
  const label = (text) => {
    const span = document.createElement("span");   // 글자를 HTML로 해석하지 않도록
    span.textContent = text;
    return span;
  };

  window.BusMap = {
    available: true,

    center() {
      const c = map.getCenter();
      return { lat: c.lat, lng: c.lng };
    },

    focus(point, zoom) {
      if (hasPos(point)) map.setView([point.lat, point.lng], zoom || 17);
    },

    fit(points) {
      const path = points.filter(hasPos).map((p) => [p.lat, p.lng]);
      if (path.length) map.fitBounds(path, { padding: [30, 30], maxZoom: 16 });
    },

    showStations(stations, onPick) {
      stationLayer.clearLayers();
      stations.filter(hasPos).forEach((s) => {
        L.circleMarker([s.lat, s.lng], { radius: 7, color: "#1d4ed8", weight: 3, fillColor: "#fff", fillOpacity: 1 })
          .bindTooltip(label(s.name))
          .on("click", () => onPick(s))
          .addTo(stationLayer);
      });
    },

    select(station) {
      if (selected) selected.remove();
      selected = null;
      if (!hasPos(station)) return;
      selected = L.marker([station.lat, station.lng], {
        icon: L.divIcon({ className: "pin", html: "<span></span>", iconSize: [30, 38], iconAnchor: [15, 38] }),
        zIndexOffset: 500,
      }).bindTooltip(label(station.name), { direction: "top", offset: [0, -36] }).addTo(map);
    },

    showMe(point) {
      if (me) me.remove();
      me = L.circleMarker([point.lat, point.lng], { radius: 9, color: "#fff", weight: 3, fillColor: "#f59e0b", fillOpacity: 1 })
        .bindTooltip(label("내 위치")).addTo(map);
      this.focus(point);
    },

    showBuses(buses, group, routeName) {
      busLayer.clearLayers();
      buses.filter(hasPos).forEach((b) => {
        const icon = document.createElement("div");
        icon.className = `bus-chip g-${group}`;
        icon.textContent = `🚌 ${routeName}`;
        L.marker([b.lat, b.lng], {
          icon: L.divIcon({ className: "bus-icon", html: icon, iconSize: null }),
          zIndexOffset: 1000,
        }).bindTooltip(label(`${b.plate} · ${b.stationName} ${b.state}`)).addTo(busLayer);
      });
    },
  };
})();
