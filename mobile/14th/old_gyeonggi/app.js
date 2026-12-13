(function () {
  "use strict";

  var ICONS = {
    resort: '<path d="M14 6l-3.75 5 2.85 3.8-1.6 1.2C9.81 13.75 7 10 7 10l-6 8h22L14 6z"/>',
    stay: '<path d="M7 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9a4 4 0 0 0-4-4z"/>',
    pension: '<path d="M12 3L2 12h3v8h5v-6h4v6h5v-8h3L12 3z"/>',
    tour: '<path d="M4 16c0 .88.39 1.67 1 2.22V20a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h8v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4S4 2.5 4 6v10zm3.5 1a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm9 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm1.5-6H6V6h12v5z"/>'
  };
  var KINDS = {
    resort: { label: "관광지", color: "#12a37f" },
    stay: { label: "관광숙박", color: "#3a6ff0" },
    pension: { label: "관광펜션", color: "#f2783c" },
    tour: { label: "시티투어", color: "#8a5cf6" }
  };
  var KIND_KEYS = Object.keys(KINDS);
  var GRADIENTS = [
    "linear-gradient(135deg,#0ea5e9,#6366f1)", "linear-gradient(135deg,#10b981,#0e7490)",
    "linear-gradient(135deg,#f97316,#e11d48)", "linear-gradient(135deg,#8b5cf6,#ec4899)",
    "linear-gradient(135deg,#14b8a6,#3b82f6)", "linear-gradient(135deg,#f59e0b,#ef4444)",
    "linear-gradient(135deg,#22c55e,#15803d)", "linear-gradient(135deg,#06b6d4,#0f766e)"
  ];
  var PAGE = 30;

  var data = window.TOUR_DATA || [];
  var state = { kind: "", sigun: "", q: "", shown: PAGE };
  var $ = function (id) { return document.getElementById(id); };
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) { return /^https?:\/\//i.test(u || "") ? u : ""; }
  function num(n) { return n == null ? "" : Number(n).toLocaleString("ko-KR"); }
  function icon(k, cls) { return '<svg class="' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[k] + "</svg>"; }
  function countBy(arr, key) {
    var m = {};
    arr.forEach(function (d) { m[d[key]] = (m[d[key]] || 0) + 1; });
    return m;
  }
  function stopsOf(course) {
    return String(course || "").split(/\s*(?:→|->)\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  // ---------- 나타나기 효과 ----------
  var io = "IntersectionObserver" in window && !reduceMotion
    ? new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
        });
      }, { threshold: 0.12 })
    : null;
  function watchReveal(root) {
    (root || document).querySelectorAll(".reveal:not(.in)").forEach(function (el, i) {
      if (!el.style.getPropertyValue("--d")) el.style.setProperty("--d", Math.min(i, 8) * 0.07 + "s");
      if (io) io.observe(el); else el.classList.add("in");
    });
  }

  // ---------- 상단 메뉴, 맨 위로 ----------
  function onScroll() {
    var y = window.scrollY;
    $("nav").classList.toggle("solid", y > 40);
    $("toTop").classList.toggle("show", y > 600);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  $("toTop").addEventListener("click", function () { window.scrollTo({ top: 0, behavior: "smooth" }); });

  // ---------- 분류 카드 (숫자 올라가기) ----------
  var kindCount = countBy(data, "kind");
  $("cats").innerHTML = KIND_KEYS.map(function (k) {
    return '<button class="cat reveal" type="button" data-k="' + k + '" style="--c:' + KINDS[k].color + '">' +
      icon(k) + '<span class="num" data-to="' + (kindCount[k] || 0) + '">0</span><span class="lbl">' + KINDS[k].label + "</span></button>";
  }).join("");
  $("cats").addEventListener("click", function (e) {
    var b = e.target.closest(".cat");
    if (b) goExplore({ kind: b.dataset.k });
  });
  function countUp(el) {
    var to = +el.dataset.to;
    if (reduceMotion) { el.textContent = num(to); return; }
    var t0 = null;
    function step(t) {
      if (!t0) t0 = t;
      var p = Math.min((t - t0) / 1200, 1);
      el.textContent = num(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  var cio = "IntersectionObserver" in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { countUp(e.target); cio.unobserve(e.target); } });
  }) : null;
  document.querySelectorAll(".cat .num").forEach(function (el) { cio ? cio.observe(el) : countUp(el); });

  // ---------- 지역 ----------
  var regionMap = {};
  data.forEach(function (d) {
    if (!d.sigun) return;
    var r = regionMap[d.sigun] || (regionMap[d.sigun] = { name: d.sigun, total: 0, resort: 0, stay: 0, pension: 0, tour: 0 });
    r.total++; r[d.kind]++;
  });
  var regions = Object.keys(regionMap).map(function (k) { return regionMap[k]; })
    .sort(function (a, b) { return b.total - a.total; });

  $("regionGrid").innerHTML = regions.slice(0, 12).map(function (r, i) {
    var bars = KIND_KEYS.map(function (k) {
      return r[k] ? '<i style="flex:' + r[k] + ";background:" + KINDS[k].color + '" title="' + KINDS[k].label + " " + r[k] + '"></i>' : "";
    }).join("");
    var SHORT = { resort: "관광지", stay: "숙박", pension: "펜션", tour: "투어" };
    var parts = KIND_KEYS.filter(function (k) { return r[k]; }).map(function (k) { return SHORT[k] + " " + r[k]; });
    return '<button class="region reveal" type="button" data-s="' + esc(r.name) + '" style="--g:' + GRADIENTS[i % GRADIENTS.length] + '">' +
      "<b>" + esc(r.name) + "</b><small>" + parts.join(" · ") + '</small><span class="bars">' + bars + '</span><span class="go">→</span></button>';
  }).join("");
  $("regionGrid").addEventListener("click", function (e) {
    var b = e.target.closest(".region");
    if (b) goExplore({ sigun: b.dataset.s });
  });

  $("heroChips").innerHTML = regions.slice(0, 6).map(function (r) {
    return '<button class="chip" type="button" data-s="' + esc(r.name) + '"># ' + esc(r.name) + "</button>";
  }).join("");
  $("heroChips").addEventListener("click", function (e) {
    var b = e.target.closest(".chip");
    if (b) goExplore({ sigun: b.dataset.s });
  });

  $("heroSearch").addEventListener("submit", function (e) {
    e.preventDefault();
    goExplore({ q: $("heroQ").value.trim() });
  });

  // ---------- 시티투어 캐러셀 (시군마다 한 코스) ----------
  var seen = {};
  var featured = data.filter(function (d) {
    if (d.kind !== "tour" || seen[d.sigun]) return false;
    seen[d.sigun] = true;
    return true;
  });
  $("carousel").innerHTML = featured.map(function (d) {
    var stops = stopsOf(d.course);
    var shown = stops.slice(0, 4).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
    if (stops.length > 4) shown += "<li>외 " + (stops.length - 4) + "곳</li>";
    var u = safeUrl(d.url);
    return '<article class="tour">' +
      '<div class="tour-top">' + icon("tour", "bus") + "<small>" + esc(d.sigun) + "</small><h3>" + esc(d.name) + "</h3></div>" +
      '<div class="tour-body"><div class="tour-meta">' +
      (d.days ? '<span class="pill">' + esc(d.days) + "</span>" : "") +
      (d.fee ? '<span class="pill fee">' + esc(d.fee) + "</span>" : "") +
      "</div>" + (shown ? '<ul class="stops">' + shown + "</ul>" : "") +
      (u ? '<a class="tour-link" href="' + esc(u) + '" target="_blank" rel="noopener">예약·안내 바로가기 →</a>' : "") +
      "</div></article>";
  }).join("") +
    '<article class="tour"><div class="tour-top"><small>전체 ' + num(kindCount.tour || 0) + '개 코스</small><h3>시티투어 모두 보기</h3></div>' +
    '<div class="tour-body"><p style="margin:0;color:var(--muted)">시·군별 모든 코스를 요일, 요금, 탑승 장소와 함께 볼 수 있어요.</p>' +
    '<a class="tour-link" href="#explore" data-all-tours>목록으로 가기 →</a></div></article>';

  $("carousel").addEventListener("click", function (e) {
    if (e.target.closest("[data-all-tours]")) { e.preventDefault(); goExplore({ kind: "tour" }); }
  });
  document.querySelectorAll(".car-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      $("carousel").scrollBy({ left: +b.dataset.dir * 316 * 2, behavior: reduceMotion ? "auto" : "smooth" });
    });
  });

  // ---------- 탭, 필터 ----------
  var tabDefs = [{ k: "", label: "전체" }].concat(KIND_KEYS.map(function (k) { return { k: k, label: KINDS[k].label }; }));
  $("tabs").innerHTML = tabDefs.map(function (t) {
    return '<button class="tab" role="tab" type="button" data-k="' + t.k + '"' + (t.k ? ' style="--c:' + KINDS[t.k].color + '"' : "") +
      ' aria-selected="' + (t.k === "") + '">' + t.label + "</button>";
  }).join("");
  $("tabs").addEventListener("click", function (e) {
    var b = e.target.closest(".tab");
    if (!b) return;
    state.kind = b.dataset.k;
    syncControls();
    update(true);
  });

  var siguns = Object.keys(regionMap).sort(function (a, b) { return a.localeCompare(b, "ko"); });
  $("sigun").insertAdjacentHTML("beforeend", siguns.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + "</option>"; }).join(""));
  $("sigun").addEventListener("change", function (e) { state.sigun = e.target.value; update(true); });

  var timer;
  $("q").addEventListener("input", function (e) {
    clearTimeout(timer);
    timer = setTimeout(function () { state.q = e.target.value.trim(); update(true); }, 150);
  });
  $("more").addEventListener("click", function () { state.shown += PAGE; render(); });

  function syncControls() {
    document.querySelectorAll(".tab").forEach(function (t) { t.setAttribute("aria-selected", t.dataset.k === state.kind); });
    $("sigun").value = state.sigun;
    $("q").value = state.q;
  }

  // 다른 영역에서 조건을 정하고 '지도로 찾기'로 이동
  function goExplore(opt) {
    state.kind = opt.kind || "";
    state.sigun = opt.sigun || "";
    state.q = opt.q || "";
    syncControls();
    update(true);
    $("explore").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  }

  // ---------- 지도 ----------
  var map = null, layer = null, markers = {}, activeIdx = null;
  if (window.L) {
    map = L.map("map", { zoomControl: false }).setView([37.5, 127.1], 9);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    var base = {
      "기본 지도": L.tileLayer("https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png", {
        maxZoom: 19, subdomains: "abc",
        attribution: "&copy; OpenStreetMap contributors, Humanitarian OSM Team"
      }),
      "지형": L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19, attribution: "Tiles &copy; Esri"
      }),
      "위성": L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19, attribution: "Tiles &copy; Esri"
      })
    };
    base["기본 지도"].addTo(map);
    L.control.layers(base, null, { position: "topright" }).addTo(map);
    layer = L.layerGroup().addTo(map);
  } else {
    $("map").innerHTML = '<p class="empty">지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>';
  }

  function pinIcon(kind) {
    return L.divIcon({
      className: "pin-wrap",
      html: '<span class="pw" style="--c:' + KINDS[kind].color + '"><span class="ping"></span><span class="pin"></span></span>',
      iconSize: [22, 22], iconAnchor: [11, 27], popupAnchor: [0, -26]
    });
  }
  function popupHtml(d) {
    return '<div class="pop"><small style="color:' + KINDS[d.kind].color + '">' + esc(KINDS[d.kind].label) +
      (d.type ? " · " + esc(d.type) : "") + "</small><b>" + esc(d.name) + "</b>" +
      (d.addr ? esc(d.addr) : "") + (d.tel ? "<br>☎ " + esc(d.tel) : "") + "</div>";
  }

  // ---------- 필터와 목록 ----------
  var filtered = [];
  function matches(d) {
    if (state.kind && d.kind !== state.kind) return false;
    if (state.sigun && d.sigun !== state.sigun) return false;
    if (state.q) {
      var words = state.q.toLowerCase().split(/\s+/);
      var hay = [d.name, d.addr, d.sigun, d.course, d.board, d.type].join(" ").toLowerCase();
      for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) === -1) return false;
    }
    return true;
  }

  function update(reset) {
    if (reset) state.shown = PAGE;
    filtered = data.filter(matches);
    activeIdx = null;
    drawMarkers();
    render();
  }

  function drawMarkers() {
    if (!map) return;
    layer.clearLayers();
    markers = {};
    var pts = [];
    filtered.forEach(function (d, i) {
      if (!d.pos) return;
      var m = L.marker(d.pos, { icon: pinIcon(d.kind), riseOnHover: true }).bindPopup(popupHtml(d));
      m.on("click", function () { setActive(i, false); });
      m.addTo(layer);
      markers[i] = m;
      pts.push(d.pos);
    });
    if (pts.length) {
      var opts = { padding: [40, 40], maxZoom: 14 };
      if (reduceMotion) map.fitBounds(pts, opts); else map.flyToBounds(pts, Object.assign({ duration: 0.8 }, opts));
    }
  }

  function setActive(i, scrollCard) {
    if (activeIdx != null && markers[activeIdx] && markers[activeIdx].getElement()) {
      markers[activeIdx].getElement().classList.remove("active");
    }
    document.querySelectorAll(".card.active").forEach(function (c) { c.classList.remove("active"); });
    activeIdx = i;
    var m = markers[i];
    if (m && m.getElement()) m.getElement().classList.add("active");
    var card = document.querySelector('.card[data-i="' + i + '"]');
    if (card) {
      card.classList.add("active");
      if (scrollCard) card.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
    }
  }

  function cardHtml(d, i) {
    var k = KINDS[d.kind];
    var rows = [];
    function row(label, v) { if (v !== "" && v != null) rows.push("<div><dt>" + label + "</dt><dd>" + v + "</dd></div>"); }

    if (d.kind === "resort") {
      row("구분", esc(d.type));
      row("지정", esc(d.since));
      row("면적", d.area ? num(Math.round(d.area)) + "㎡" : "");
      row("운영", esc(d.operator));
    } else if (d.kind === "tour") {
      row("운행", esc(d.days));
      row("요금", esc(d.fee));
      row("탑승", esc(d.board));
      row("문의", esc(d.tel));
      var u = safeUrl(d.url);
      row("안내", u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">홈페이지</a>' : "");
    } else {
      row("전화", esc(d.tel));
      row("객실", d.rooms ? num(d.rooms) + "실" : "");
      row("층수", d.floors ? d.floors + "층" : "");
      row("등록", esc(d.since));
    }
    var stops = d.kind === "tour" ? stopsOf(d.course).join(" → ") : "";

    return '<li class="card' + (d.pos ? "" : " nomap") + '" style="--c:' + k.color + ";--d:" + ((i % PAGE) * 0.03) + 's" data-i="' + i + '"' + (d.pos ? ' tabindex="0"' : "") + ">" +
      '<span class="tag">' + k.label + '</span><span class="sigun">' + esc(d.sigun) + "</span>" +
      "<h3>" + esc(d.name) + "</h3>" +
      (d.addr ? '<p class="addr">' + esc(d.addr) + "</p>" : "") +
      (rows.length ? "<dl>" + rows.join("") + "</dl>" : "") +
      (stops ? '<p class="course">' + esc(stops) + "</p>" : "") +
      "</li>";
  }

  function render() {
    var list = $("list");
    var withMap = filtered.filter(function (d) { return d.pos; }).length;
    $("count").textContent = num(filtered.length) + "곳을 찾았어요" + (filtered.length && withMap < filtered.length ? " · 지도에는 " + num(withMap) + "곳" : "");
    if (!filtered.length) {
      list.innerHTML = '<li class="empty">조건에 맞는 곳이 없어요. 검색어나 지역을 바꿔 보세요.</li>';
      $("more").hidden = true;
      return;
    }
    var start = list.querySelectorAll(".card").length;
    var isMore = state.shown > PAGE && start > 0 && start < state.shown;
    if (isMore) {
      list.insertAdjacentHTML("beforeend", filtered.slice(start, state.shown).map(function (d, j) { return cardHtml(d, start + j); }).join(""));
    } else {
      list.innerHTML = filtered.slice(0, state.shown).map(cardHtml).join("");
    }
    $("more").hidden = state.shown >= filtered.length;
  }

  function focusCard(el) {
    var i = +el.dataset.i;
    var m = markers[i];
    if (!m) return;
    if (reduceMotion) map.setView(m.getLatLng(), 15); else map.flyTo(m.getLatLng(), 15, { duration: 0.9 });
    map.once("moveend", function () { m.openPopup(); });
    setActive(i, false);
    if (window.innerWidth <= 900) $("map").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  }
  $("list").addEventListener("click", function (e) {
    if (e.target.closest("a")) return;
    var c = e.target.closest(".card");
    if (c) focusCard(c);
  });
  $("list").addEventListener("keydown", function (e) {
    var c = e.target.closest(".card");
    if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); focusCard(c); }
  });

  // ---------- 시작 ----------
  update(true);
  watchReveal();
  onScroll();
  // 히어로는 바로 보이도록
  document.querySelectorAll(".hero .reveal").forEach(function (el) { el.classList.add("in"); });
})();
