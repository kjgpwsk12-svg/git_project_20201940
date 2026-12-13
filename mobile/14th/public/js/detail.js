// 상세 화면: 사진 갤러리, 소개, 이용 정보, 지도, 주변 여행지
(function () {
  "use strict";

  var T = CONFIG.types;
  var map = null;

  function render(el, ctx) {
    var id = ctx.params[0];
    el.innerHTML = '<div class="detail-loading">' +
      '<div class="d-hero skel-bg"></div><div class="wrap"><div class="skel-line w40"></div><div class="skel-line w70"></div><div class="skel-line w60"></div></div></div>';

    UI.track(API.common(id)).then(function (r) {
      if (!ctx.isCurrent()) return;
      var c = r.items[0];
      if (!c) { el.innerHTML = '<div class="wrap pad">' + UI.empty("여행지 정보를 찾지 못했어요.") + "</div>"; return; }
      document.title = c.title + " · 여행 안내";
      draw(el, ctx, c);
    }).catch(function (e) {
      if (!ctx.isCurrent()) return;
      el.innerHTML = '<div class="wrap pad">' + UI.errorBox(e.message) + "</div>";
    });
  }

  function draw(el, ctx, c) {
    var t = T[c.contenttypeid] || { label: "여행지", color: "#555", icon: "pin" };
    var main = U.img(c.firstimage);
    var home = U.firstUrl(c.homepage);
    var tel = U.plain(c.tel);
    var hasPos = c.mapx && c.mapy && +c.mapx > 0;

    el.innerHTML =
      '<header class="d-hero" style="--c:' + t.color + '">' +
        (main ? '<img class="d-bg" src="' + U.esc(main) + '" alt="" onload="this.classList.add(\'loaded\')">' : '<div class="d-bg noimg-bg"></div>') +
        '<div class="d-shade"></div>' +
        '<div class="wrap d-hero-in">' +
          '<p class="crumb"><a href="#/">홈</a> / <a href="#/list?' + U.qs({ type: c.contenttypeid, region: ctx.region }) + '">' + t.label + "</a></p>" +
          '<span class="badge up">' + U.icon(t.icon) + t.label + "</span>" +
          '<h1 class="up" style="--d:.1s">' + U.esc(c.title) + "</h1>" +
          '<p class="d-addr up" style="--d:.2s">' + U.icon("pin") + U.esc([c.addr1, c.addr2].filter(Boolean).join(" ") || "주소 정보 없음") + "</p>" +
          '<div class="d-actions up" style="--d:.3s">' +
            (hasPos ? '<a class="btn glass" href="#mapSec" data-jump="mapSec">' + U.icon("map") + "지도</a>" : "") +
            (tel ? '<a class="btn glass" href="tel:' + U.esc(tel.replace(/[^0-9+]/g, "")) + '">' + U.icon("phone") + U.esc(tel) + "</a>" : "") +
            (home ? '<a class="btn glass" href="' + U.esc(home) + '" target="_blank" rel="noopener">' + U.icon("globe") + "홈페이지</a>" : "") +
            '<button class="btn glass" type="button" id="shareBtn">' + U.icon("arrow") + "링크 복사</button>" +
          "</div>" +
        "</div>" +
      "</header>" +

      '<div class="wrap d-body">' +
        '<div class="d-main">' +
          '<section class="d-sec reveal" id="gallerySec" hidden><h2>사진</h2><div class="gallery" id="gallery"></div></section>' +
          (c.overview ? '<section class="d-sec reveal"><h2>소개</h2><p class="overview">' + U.richText(c.overview) + "</p></section>" : "") +
          '<section class="d-sec reveal" id="courseSec" hidden><h2>코스 따라가기</h2><ol class="course" id="course"></ol></section>' +
          '<section class="d-sec reveal" id="mapSec"' + (hasPos ? "" : " hidden") + '><h2>위치</h2><div class="d-map" id="dMap"></div></section>' +
        "</div>" +
        '<aside class="d-side"><div class="info-card reveal" id="infoCard"><h2>이용 안내</h2><div class="skel-line w70"></div><div class="skel-line w60"></div><div class="skel-line w40"></div></div></aside>' +
      "</div>" +

      '<section class="sec wrap" id="nearSec"' + (hasPos ? "" : " hidden") + '>' +
        '<div class="sec-head reveal"><div><h2>주변 5km 여행지</h2><p>' + U.esc(c.title) + " 근처에서 함께 들르기 좋은 곳이에요.</p></div>" +
        '<div class="sec-tools"><button class="round" type="button" data-scroll="nearTrack" data-d="-1" aria-label="이전">‹</button><button class="round" type="button" data-scroll="nearTrack" data-d="1" aria-label="다음">›</button></div></div>' +
        '<div class="track" id="nearTrack">' + UI.skeletons(4, "wide") + "</div>" +
      "</section>";

    UI.carouselButtons(el);
    UI.reveal(el);

    el.querySelector("#shareBtn").addEventListener("click", function () {
      var b = this;
      var done = function () { b.lastChild.textContent = "복사했어요"; setTimeout(function () { b.lastChild.textContent = "링크 복사"; }, 1800); };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done, done); else done();
    });
    el.querySelectorAll("[data-jump]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        document.getElementById(a.dataset.jump).scrollIntoView({ behavior: U.reduceMotion ? "auto" : "smooth" });
      });
    });

    // 지도
    if (hasPos) {
      map = UI.makeMap(el.querySelector("#dMap"));
      if (map) {
        var pos = [+c.mapy, +c.mapx];
        map.setView(pos, 15);
        L.marker(pos, { icon: UI.pin(c.contenttypeid) }).addTo(map).bindPopup("<b>" + U.esc(c.title) + "</b>");
      }
    }

    // 사진 모음
    UI.track(API.images(c.contentid)).then(function (r) {
      if (!ctx.isCurrent()) return;
      var urls = r.items.map(function (i) { return U.img(i.originimgurl); }).filter(Boolean);
      if (main && urls.indexOf(main) === -1) urls.unshift(main);
      if (urls.length < 2) return;
      var sec = el.querySelector("#gallerySec");
      sec.hidden = false;
      var shown = urls.slice(0, 9);
      el.querySelector("#gallery").innerHTML = shown.map(function (u, i) {
        var extra = i === shown.length - 1 && urls.length > shown.length ? '<span class="g-more">+' + (urls.length - shown.length) + "</span>" : "";
        return '<button type="button" class="g-item' + (i === 0 ? " g-big" : "") + '" data-i="' + i + '"><img src="' + U.esc(u) + '" alt="' + U.esc(c.title) + " 사진 " + (i + 1) + '" loading="lazy" onload="this.classList.add(\'loaded\')">' + extra + "</button>";
      }).join("");
      el.querySelector("#gallery").addEventListener("click", function (e) {
        var b = e.target.closest(".g-item");
        if (b) UI.lightbox(urls, +b.dataset.i);
      });
      UI.reveal(el);
    }).catch(function () {});

    // 이용 안내
    Promise.all([
      UI.track(API.intro(c.contentid, c.contenttypeid)).catch(function () { return { items: [] }; }),
      UI.track(API.info(c.contentid, c.contenttypeid)).catch(function () { return { items: [] }; })
    ]).then(function (res) {
      if (!ctx.isCurrent()) return;
      var intro = res[0].items[0] || {};
      var infos = res[1].items;
      var rows = [];
      var labels = CONFIG.introLabels[c.contenttypeid] || {};
      Object.keys(labels).forEach(function (k) {
        var v = intro[k];
        if (!v || v === "0") return;
        if (k === "eventstartdate" || k === "eventenddate") v = U.date(v);
        if (k === "kidsfacility") v = v === "1" ? "있음" : "";
        if (v) rows.push([labels[k], U.richText(v)]);
      });
      if (c.contenttypeid === "25") {
        drawCourse(el, infos);
      } else {
        infos.forEach(function (i) {
          if (i.infoname && i.infotext) rows.push([U.esc(U.plain(i.infoname)), U.richText(i.infotext)]);
        });
      }
      var facil = "";
      if (c.contenttypeid === "32") {
        var f = Object.keys(CONFIG.lodgingFacilities).filter(function (k) { return intro[k] === "1"; });
        if (f.length) facil = '<div class="facil">' + f.map(function (k) { return "<span>" + CONFIG.lodgingFacilities[k] + "</span>"; }).join("") + "</div>";
      }
      var card = el.querySelector("#infoCard");
      card.innerHTML = "<h2>이용 안내</h2>" +
        (rows.length ? "<dl>" + rows.map(function (r) { return "<div><dt>" + r[0] + "</dt><dd>" + r[1] + "</dd></div>"; }).join("") + "</dl>" : '<p class="muted">등록된 이용 안내가 없어요.</p>') +
        facil +
        '<p class="src">자료: 한국관광공사 관광정보</p>';
    });

    // 주변 여행지
    if (hasPos) {
      UI.track(API.nearby(c.mapx, c.mapy, 16)).then(function (r) {
        if (!ctx.isCurrent()) return;
        var items = r.items.filter(function (i) { return i.contentid !== c.contentid; });
        var withImg = items.filter(function (i) { return i.firstimage; });
        if (withImg.length >= 4) items = withImg;
        var track = el.querySelector("#nearTrack");
        track.innerHTML = items.length ? items.slice(0, 12).map(function (i) { return UI.card(i, { cls: "wide" }); }).join("") : UI.empty("주변 여행지 정보가 없어요.");
        UI.reveal(track);
      }).catch(function (e) {
        if (ctx.isCurrent()) el.querySelector("#nearTrack").innerHTML = UI.errorBox(e.message);
      });
    }
  }

  function drawCourse(el, infos) {
    if (!infos.length) return;
    infos.sort(function (a, b) { return (+a.subnum) - (+b.subnum); });
    el.querySelector("#courseSec").hidden = false;
    el.querySelector("#course").innerHTML = infos.map(function (s, i) {
      var img = U.img(s.subdetailimg);
      var inner = (img ? '<img src="' + U.esc(img) + '" alt="" loading="lazy" onload="this.classList.add(\'loaded\')" onerror="this.remove()">' : "") +
        "<div><b>" + U.esc(U.plain(s.subname)) + "</b><p>" + U.esc(U.plain(s.subdetailoverview)) + "</p></div>";
      var href = s.subcontentid ? "#/place/" + encodeURIComponent(s.subcontentid) : "";
      return '<li class="reveal"><span class="step">' + (i + 1) + "</span>" +
        (href ? '<a class="c-box" href="' + href + '">' + inner + "</a>" : '<div class="c-box">' + inner + "</div>") + "</li>";
    }).join("");
    UI.reveal(el);
  }

  function leave() {
    if (map) { map.remove(); map = null; }
  }

  window.DetailView = { render: render, leave: leave };
})();
