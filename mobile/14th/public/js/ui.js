// 화면 조각(카드, 스켈레톤)과 효과(나타나기, 사진 페이드, 라이트박스, 로딩 막대)
(function () {
  "use strict";

  var T = CONFIG.types;

  // ---------- 장소 카드 ----------
  function card(it, opt) {
    opt = opt || {};
    var t = T[it.contenttypeid] || { label: "여행지", color: "#555" };
    var img = U.img(it.firstimage || it.firstimage2);
    var when = "";
    if (it.eventstartdate) {
      when = '<span class="card-date">' + U.icon("calendar") + U.shortDate(it.eventstartdate) + " ~ " + U.shortDate(it.eventenddate) + "</span>";
    }
    var dist = it.dist ? '<span class="card-dist">' + (Number(it.dist) / 1000).toFixed(1) + "km</span>" : "";
    return '<a class="card reveal ' + (opt.cls || "") + '" href="#/place/' + encodeURIComponent(it.contentid) + '" style="--c:' + t.color + '">' +
      '<div class="card-img">' +
        (img ? '<img src="' + U.esc(img) + '" alt="" loading="lazy" onload="this.classList.add(\'loaded\')" onerror="this.remove()">' : "") +
        '<div class="noimg">' + U.icon(t.icon) + "</div>" +
        '<span class="badge">' + t.label + "</span>" + dist +
      "</div>" +
      '<div class="card-body">' +
        "<h3>" + U.esc(it.title) + "</h3>" +
        '<p class="card-addr">' + U.icon("pin") + U.esc(U.sigungu(it.addr1) || "주소 정보 없음") + "</p>" +
        when +
      "</div></a>";
  }

  function skeletons(n, cls) {
    var s = "";
    for (var i = 0; i < n; i++) s += '<div class="card skel ' + (cls || "") + '"><div class="card-img"></div><div class="card-body"><i></i><i></i></div></div>';
    return s;
  }

  function errorBox(msg, retry) {
    return '<div class="error-box"><b>앗, 불러오지 못했어요</b><p>' + U.esc(msg) + "</p>" +
      (retry ? '<button class="btn" type="button" data-retry>다시 시도</button>' : "") + "</div>";
  }

  function empty(msg) {
    return '<div class="empty-box">' + U.icon("search") + "<p>" + U.esc(msg) + "</p></div>";
  }

  // ---------- 스크롤하면 나타나기 ----------
  var io = ("IntersectionObserver" in window && !U.reduceMotion) ? new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    });
  }, { threshold: 0.1, rootMargin: "0px 0px -40px 0px" }) : null;

  function reveal(root) {
    var els = (root || document).querySelectorAll(".reveal:not(.in)");
    els.forEach(function (el, i) {
      el.style.setProperty("--d", (i % 8) * 0.06 + "s");
      if (io) io.observe(el); else el.classList.add("in");
    });
  }

  // ---------- 위쪽 로딩 막대 ----------
  var bar = null, pending = 0;
  function loading(on) {
    if (!bar) bar = document.getElementById("progress");
    pending += on ? 1 : -1;
    if (pending < 0) pending = 0;
    bar.classList.toggle("on", pending > 0);
  }
  function track(promise) {
    loading(true);
    return promise.then(function (v) { loading(false); return v; }, function (e) { loading(false); throw e; });
  }

  // ---------- 사진 크게 보기 ----------
  var lb = { list: [], i: 0 };
  function lightbox(list, i) {
    lb.list = list; lb.i = i || 0;
    var box = document.getElementById("lightbox");
    box.hidden = false;
    requestAnimationFrame(function () { box.classList.add("open"); });
    showLb();
    document.body.style.overflow = "hidden";
    box.querySelector(".lb-close").focus();
  }
  function showLb() {
    var box = document.getElementById("lightbox");
    var img = box.querySelector(".lb-img");
    img.classList.remove("loaded");
    img.src = lb.list[lb.i];
    box.querySelector(".lb-count").textContent = (lb.i + 1) + " / " + lb.list.length;
    box.querySelectorAll(".lb-nav").forEach(function (b) { b.hidden = lb.list.length < 2; });
  }
  function closeLb() {
    var box = document.getElementById("lightbox");
    box.classList.remove("open");
    document.body.style.overflow = "";
    setTimeout(function () { box.hidden = true; }, U.reduceMotion ? 0 : 250);
  }
  function stepLb(d) {
    lb.i = (lb.i + d + lb.list.length) % lb.list.length;
    showLb();
  }
  document.addEventListener("DOMContentLoaded", function () {
    var box = document.getElementById("lightbox");
    box.querySelector(".lb-img").addEventListener("load", function () { this.classList.add("loaded"); });
    box.addEventListener("click", function (e) {
      if (e.target.closest(".lb-close") || e.target === box) closeLb();
      var nav = e.target.closest(".lb-nav");
      if (nav) stepLb(+nav.dataset.d);
    });
    document.addEventListener("keydown", function (e) {
      if (box.hidden) return;
      if (e.key === "Escape") closeLb();
      if (e.key === "ArrowLeft") stepLb(-1);
      if (e.key === "ArrowRight") stepLb(1);
    });
  });

  // ---------- 가로 캐러셀 버튼 ----------
  function carouselButtons(root) {
    root.querySelectorAll("[data-scroll]").forEach(function (b) {
      b.addEventListener("click", function () {
        var track = document.getElementById(b.dataset.scroll);
        track.scrollBy({ left: +b.dataset.d * track.clientWidth * 0.8, behavior: U.reduceMotion ? "auto" : "smooth" });
      });
    });
  }

  // ---------- 지도 ----------
  function makeMap(el, opts) {
    if (!window.L) { el.innerHTML = '<p class="map-off">지도를 불러오지 못했어요.</p>'; return null; }
    var map = L.map(el, Object.assign({ zoomControl: false, scrollWheelZoom: false }, opts || {}));
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer(CONFIG.tiles.url, { maxZoom: 19, subdomains: CONFIG.tiles.subdomains, attribution: CONFIG.tiles.attribution }).addTo(map);
    map.on("focus", function () { map.scrollWheelZoom.enable(); });
    map.on("blur", function () { map.scrollWheelZoom.disable(); });
    return map;
  }
  function pin(type) {
    var c = (T[type] || {}).color || "#e5484d";
    return L.divIcon({
      className: "pin-wrap",
      html: '<span class="pin" style="--c:' + c + '"></span>',
      iconSize: [26, 26], iconAnchor: [13, 30], popupAnchor: [0, -28]
    });
  }

  window.UI = {
    card: card, skeletons: skeletons, errorBox: errorBox, empty: empty,
    reveal: reveal, track: track, lightbox: lightbox, carouselButtons: carouselButtons,
    makeMap: makeMap, pin: pin
  };
})();
