// 전체 흐름: 주소(#/...)에 맞는 화면을 그리고, 지역 선택과 상단 메뉴를 관리한다
(function () {
  "use strict";

  var app = document.getElementById("app");
  var nav = document.getElementById("nav");
  var regionSel = document.getElementById("regionSel");
  var routeNo = 0;
  var current = null;
  var regions = [];

  var VIEWS = [
    { re: /^\/?$/, view: HomeView, name: "home" },
    { re: /^\/list$/, view: ListView, name: "list" },
    { re: /^\/place\/([^/]+)$/, view: DetailView, name: "place" }
  ];

  function getRegion() {
    try { return localStorage.getItem("region") || CONFIG.defaultRegion; } catch (e) { return CONFIG.defaultRegion; }
  }
  function setRegion(code) {
    try { localStorage.setItem("region", code); } catch (e) {}
  }
  function regionName(code) {
    var r = regions.filter(function (x) { return x.code === code; })[0];
    return r ? r.name : "대한민국";
  }

  function route() {
    var h = location.hash.replace(/^#/, "") || "/";
    var qi = h.indexOf("?");
    var path = qi < 0 ? h : h.slice(0, qi);
    var query = U.parseQs(qi < 0 ? "" : h.slice(qi + 1));

    var match = null, params = [];
    for (var i = 0; i < VIEWS.length; i++) {
      var m = path.match(VIEWS[i].re);
      if (m) { match = VIEWS[i]; params = m.slice(1).map(decodeURIComponent); break; }
    }
    if (!match) { location.hash = "#/"; return; }

    // 목록에서 지역을 바꾸면 사이트 전체 지역도 바꾼다
    if (match.name === "list" && query.region != null && query.region !== getRegion()) {
      setRegion(query.region);
      regionSel.value = query.region;
    }

    if (current && current.leave) current.leave();
    current = match.view;
    var no = ++routeNo;
    var region = getRegion();
    var ctx = {
      params: params, query: query, region: region, regionName: regionName(region), regions: regions,
      isCurrent: function () { return no === routeNo; }
    };

    document.title = "여행 안내 · " + ctx.regionName;
    document.body.dataset.page = match.name;
    app.classList.remove("enter");
    void app.offsetWidth;   // 애니메이션 다시 시작
    app.classList.add("enter");
    window.scrollTo(0, 0);
    match.view.render(app, ctx);
    onScroll();
  }

  // ---------- 상단 메뉴 ----------
  function onScroll() {
    var y = window.scrollY;
    nav.classList.toggle("solid", y > 60);
    document.getElementById("toTop").classList.toggle("show", y > 700);
    // 히어로 사진 살짝 늦게 움직이기
    var slides = document.querySelector(".slides, .d-bg");
    if (slides && !U.reduceMotion && y > 0 && y < 900) slides.style.transform = "translateY(" + y * 0.25 + "px)";
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  document.getElementById("toTop").addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: U.reduceMotion ? "auto" : "smooth" });
  });
  document.getElementById("menuBtn").addEventListener("click", function () {
    nav.classList.toggle("open");
  });
  nav.addEventListener("click", function (e) {
    if (e.target.closest(".nav-links a")) nav.classList.remove("open");
  });

  regionSel.addEventListener("change", function () {
    setRegion(regionSel.value);
    var h = location.hash;
    if (h.indexOf("#/list") === 0) {
      var q = U.parseQs(h.split("?")[1]);
      q.region = regionSel.value; q.sigungu = "";
      location.hash = "#/list?" + U.qs(q);
    } else {
      route();
    }
  });

  // ---------- 시작 ----------
  function start() {
    API.regions().then(function (r) {
      regions = r.items.map(function (x) { return { code: String(x.code), name: x.name }; });
    }).catch(function () {
      regions = [{ code: "41", name: "경기도" }];
    }).then(function () {
      regionSel.innerHTML = '<option value="">전국</option>' + regions.map(function (x) {
        return '<option value="' + U.esc(x.code) + '">' + U.esc(x.name) + "</option>";
      }).join("");
      var cur = getRegion();
      if (cur !== "" && !regions.some(function (x) { return x.code === cur; })) { cur = CONFIG.defaultRegion; setRegion(cur); }
      regionSel.value = cur;
      window.addEventListener("hashchange", route);
      route();
    });
  }
  start();
})();
