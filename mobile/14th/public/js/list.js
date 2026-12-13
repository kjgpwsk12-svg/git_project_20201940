// 둘러보기(목록) 화면: 지역·시군·종류·검색어로 거르고, 사진 카드 또는 지도로 본다
(function () {
  "use strict";

  var T = CONFIG.types;
  var map = null, layer = null, sentinelIO = null;

  function render(el, ctx) {
    var q = ctx.query;
    var st = {
      region: q.region || ctx.region,
      sigungu: q.sigungu || "",
      type: q.type || "",
      q: q.q || "",
      view: q.view === "map" ? "map" : "grid",
      page: 0, total: 0, items: [], busy: false, done: false
    };
    var t = T[st.type];
    var title = st.q ? "‘" + U.esc(st.q) + "’ 검색 결과" : t ? t.label : "모든 여행지";

    var typeChips = '<a class="chip' + (!st.type ? " on" : "") + '" href="' + link({ type: "" }) + '">전체</a>' +
      Object.keys(T).map(function (k) {
        return '<a class="chip' + (st.type === k ? " on" : "") + '" style="--c:' + T[k].color + '" href="' + link({ type: k }) + '">' + U.icon(T[k].icon) + T[k].label + "</a>";
      }).join("");

    el.innerHTML =
      '<header class="page-head" style="--c:' + (t ? t.color : "#0b84c6") + '">' +
        '<div class="wrap"><p class="crumb"><a href="#/">홈</a> / 둘러보기</p>' +
        '<h1 class="up">' + title + "</h1>" +
        '<p class="up sub" id="listSub" style="--d:.1s">불러오는 중…</p></div>' +
      "</header>" +
      '<div class="filterbar"><div class="wrap fb-in">' +
        '<div class="chips" role="tablist">' + typeChips + "</div>" +
        '<div class="fb-row">' +
          '<select id="fRegion" aria-label="시·도"><option value="">전국</option></select>' +
          '<select id="fSigungu" aria-label="시·군·구"><option value="">시·군·구 전체</option></select>' +
          '<form id="fSearch" class="fb-search" role="search">' + U.icon("search") +
            '<input name="q" type="search" value="' + U.esc(st.q) + '" placeholder="검색어" aria-label="검색어"></form>' +
          '<div class="toggle" role="group" aria-label="보기 방식">' +
            '<a class="' + (st.view === "grid" ? "on" : "") + '" href="' + link({ view: "" }) + '">' + U.icon("grid") + "사진</a>" +
            '<a class="' + (st.view === "map" ? "on" : "") + '" href="' + link({ view: "map" }) + '">' + U.icon("map") + "지도</a>" +
          "</div>" +
        "</div>" +
      "</div></div>" +
      '<section class="wrap list-body ' + st.view + '">' +
        (st.view === "map" ? '<div class="list-map" id="listMap"></div>' : "") +
        '<div class="grid g4" id="results">' + UI.skeletons(8) + "</div>" +
        '<div id="sentinel"></div>' +
        '<button class="btn more-btn" type="button" id="moreBtn" hidden>더 보기</button>' +
      "</section>";

    function link(change) {
      var o = { type: st.type, region: st.region, sigungu: st.sigungu, q: st.q, view: st.view === "map" ? "map" : "" };
      Object.keys(change).forEach(function (k) { o[k] = change[k]; });
      if ("region" in change) o.sigungu = "";
      return "#/list?" + U.qs(o);
    }

    // 지역 선택
    var regionSel = el.querySelector("#fRegion"), sgSel = el.querySelector("#fSigungu");
    ctx.regions.forEach(function (r) {
      regionSel.insertAdjacentHTML("beforeend", '<option value="' + U.esc(r.code) + '">' + U.esc(r.name) + "</option>");
    });
    regionSel.value = st.region;
    regionSel.addEventListener("change", function () { location.hash = link({ region: regionSel.value }); });
    if (st.region) {
      API.sigungus(st.region).then(function (r) {
        if (!ctx.isCurrent()) return;
        // "수원시 장안구" 같은 구 단위는 빼고 시·군만
        r.items.filter(function (s) { return s.name.indexOf(" ") === -1; }).forEach(function (s) {
          sgSel.insertAdjacentHTML("beforeend", '<option value="' + U.esc(s.code) + '">' + U.esc(s.name) + "</option>");
        });
        sgSel.value = st.sigungu;
      }).catch(function () {});
    } else {
      sgSel.disabled = true;
    }
    sgSel.addEventListener("change", function () { location.hash = link({ sigungu: sgSel.value }); });
    el.querySelector("#fSearch").addEventListener("submit", function (e) {
      e.preventDefault();
      location.hash = link({ q: this.q.value.trim() });
    });

    // 지도
    if (st.view === "map") {
      map = UI.makeMap(el.querySelector("#listMap"));
      if (map) { map.setView([36.4, 127.8], 7); layer = L.featureGroup().addTo(map); }
    }

    var results = el.querySelector("#results");
    var moreBtn = el.querySelector("#moreBtn");
    moreBtn.addEventListener("click", loadMore);

    // 아래 끝에 닿으면 자동으로 더 불러오기
    if ("IntersectionObserver" in window) {
      sentinelIO = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting && st.page > 0) loadMore();
      }, { rootMargin: "600px" });
      sentinelIO.observe(el.querySelector("#sentinel"));
    }

    loadMore();

    function fetchPage(page) {
      var o = { region: st.region, sigungu: st.sigungu, type: st.type, keyword: st.q, page: page };
      if (st.type === "15" && !st.q) return API.festivals({ region: st.region, sigungu: st.sigungu, page: page, rows: CONFIG.pageSize });
      return API.list(o);
    }

    function loadMore() {
      if (st.busy || st.done) return;
      st.busy = true;
      moreBtn.hidden = true;
      var page = st.page + 1;
      if (page > 1) results.insertAdjacentHTML("beforeend", UI.skeletons(4).replace(/class="card skel/g, 'class="card skel tmp'));
      UI.track(fetchPage(page)).then(function (r) {
        if (!ctx.isCurrent()) return;
        results.querySelectorAll(".skel").forEach(function (s) { s.remove(); });
        st.page = page;
        st.total = r.totalCount;
        st.items = st.items.concat(r.items);
        st.done = st.items.length >= st.total || !r.items.length;
        el.querySelector("#listSub").textContent = st.total ? U.num(st.total) + "곳을 찾았어요" : "조건에 맞는 곳이 없어요";
        if (!st.items.length) {
          results.innerHTML = UI.empty("조건에 맞는 곳이 없어요. 지역이나 검색어를 바꿔 보세요.");
        } else {
          results.insertAdjacentHTML("beforeend", r.items.map(function (it) { return UI.card(it); }).join(""));
          UI.reveal(results);
        }
        addMarkers(r.items, page === 1);
        moreBtn.hidden = st.done;
        st.busy = false;
      }).catch(function (e) {
        if (!ctx.isCurrent()) return;
        results.querySelectorAll(".skel").forEach(function (s) { s.remove(); });
        results.insertAdjacentHTML("beforeend", UI.errorBox(e.message, true));
        var retry = results.querySelector("[data-retry]");
        if (retry) retry.addEventListener("click", function () { retry.closest(".error-box").remove(); loadMore(); });
        st.busy = false;
      });
    }

    function addMarkers(items, first) {
      if (!map) return;
      items.forEach(function (it) {
        if (!it.mapx || !it.mapy) return;
        var img = U.img(it.firstimage2 || it.firstimage);
        var html = '<a class="map-pop" href="#/place/' + encodeURIComponent(it.contentid) + '">' +
          (img ? '<img src="' + U.esc(img) + '" alt="">' : "") +
          "<b>" + U.esc(it.title) + "</b><small>" + U.esc(it.addr1 || "") + "</small></a>";
        L.marker([+it.mapy, +it.mapx], { icon: UI.pin(it.contenttypeid), riseOnHover: true }).bindPopup(html, { maxWidth: 240 }).addTo(layer);
      });
      if (layer.getLayers().length && first) map.fitBounds(layer.getBounds(), { padding: [40, 40], maxZoom: 13 });
    }
  }

  function leave() {
    if (sentinelIO) { sentinelIO.disconnect(); sentinelIO = null; }
    if (map) { map.remove(); map = null; layer = null; }
  }

  window.ListView = { render: render, leave: leave };
})();
