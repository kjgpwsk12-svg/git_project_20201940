// 홈 화면
(function () {
  "use strict";

  var T = CONFIG.types;
  var slideTimer = null;

  function withImage(items) {
    return items.filter(function (it) { return it.firstimage; });
  }

  function section(id, title, sub, moreHref, inner, extraHead) {
    return '<section class="sec wrap" id="' + id + '">' +
      '<div class="sec-head reveal"><div><h2>' + title + "</h2><p>" + sub + "</p></div>" +
      '<div class="sec-tools">' + (extraHead || "") + (moreHref ? '<a class="more-link" href="' + moreHref + '">더 보기 ' + U.icon("arrow") + "</a>" : "") + "</div></div>" +
      inner + "</section>";
  }

  function render(el, ctx) {
    clearInterval(slideTimer);
    var region = ctx.region, rname = ctx.regionName;

    var cats = Object.keys(T).map(function (k) {
      return '<a class="cat reveal" href="#/list?' + U.qs({ type: k, region: region }) + '" style="--c:' + T[k].color + '">' +
        '<span class="cat-ic">' + U.icon(T[k].icon) + "</span><span>" + T[k].label + "</span></a>";
    }).join("");

    el.innerHTML =
      '<header class="hero" id="hero">' +
        '<div class="slides" id="slides"><div class="slide on skel-bg"></div></div>' +
        '<div class="hero-shade"></div>' +
        '<div class="wrap hero-in">' +
          '<p class="eyebrow up" style="--d:.05s">KOREA TRAVEL GUIDE</p>' +
          '<h1 class="up" style="--d:.15s"><span class="hl">' + U.esc(rname) + "</span>,<br>어디까지 가 봤나요?</h1>" +
          '<p class="lead up" style="--d:.25s">사진으로 먼저 떠나 보는 여행. 가 볼 곳, 먹을 곳, 묵을 곳을 한 번에 찾아보세요.</p>' +
          '<form class="search up" style="--d:.35s" id="homeSearch" role="search">' + U.icon("search") +
            '<input name="q" type="search" placeholder="가고 싶은 곳을 검색해 보세요 (예: 수목원, 한옥, 캠핑)" aria-label="검색어">' +
            '<button type="submit">검색</button></form>' +
          '<div class="slide-cap up" style="--d:.45s" id="slideCap"></div>' +
        "</div>" +
        '<div class="dots" id="dots"></div>' +
        '<a class="scroll-hint" href="#cats" aria-label="아래로">' + "<span></span></a>" +
      "</header>" +

      '<section class="wrap cats" id="cats">' + cats + "</section>" +

      section("fest", "지금 열리는 축제", U.esc(rname) + "에서 오늘부터 열리는 축제와 행사예요.", "#/list?" + U.qs({ type: "15", region: region }),
        '<div class="track" id="festTrack">' + UI.skeletons(4, "wide") + "</div>",
        '<button class="round" type="button" data-scroll="festTrack" data-d="-1" aria-label="이전">‹</button><button class="round" type="button" data-scroll="festTrack" data-d="1" aria-label="다음">›</button>') +

      section("spots", "꼭 가 볼 만한 곳", "사진으로 미리 보는 " + U.esc(rname) + "의 관광지예요.", "#/list?" + U.qs({ type: "12", region: region }),
        '<div class="bento" id="bento">' + UI.skeletons(9) + "</div>") +

      '<section class="band">' +
        section("course", "추천 여행코스", "하루 동안 둘러보기 좋은 코스를 골라 봤어요.", "#/list?" + U.qs({ type: "25", region: region }),
          '<div class="grid g3" id="courseGrid">' + UI.skeletons(3) + "</div>") +
      "</section>" +

      section("food", "맛있는 한 끼", "여행의 절반은 먹는 재미죠.", "#/list?" + U.qs({ type: "39", region: region }),
        '<div class="grid g4" id="foodGrid">' + UI.skeletons(4) + "</div>") +

      section("stay", "편안한 하룻밤", "여행을 마무리할 숙소예요.", "#/list?" + U.qs({ type: "32", region: region }),
        '<div class="grid g4" id="stayGrid">' + UI.skeletons(4) + "</div>");

    UI.carouselButtons(el);
    UI.reveal(el);

    el.querySelector("#homeSearch").addEventListener("submit", function (e) {
      e.preventDefault();
      var q = this.q.value.trim();
      location.hash = "#/list?" + U.qs({ q: q, region: region });
    });

    var alive = function () { return ctx.isCurrent(); };

    // 히어로 슬라이드: 관광지 사진
    UI.track(API.list({ region: region, type: "12", rows: 30 })).then(function (r) {
      if (!alive()) return;
      var pics = withImage(r.items);
      var hero = pics.slice(0, 6);
      startSlides(hero);
      // 큰 사진 1장 + 작은 사진 8장 (칸이 비지 않게 5장 또는 9장)
      var rest = pics.slice(6, 15);
      if (rest.length < 9) rest = pics.slice(0, 9);
      if (rest.length < 9) rest = rest.slice(0, 5);
      fill("bento", rest.map(function (it, i) { return UI.card(it, { cls: i === 0 ? "big" : "" }); }).join(""), "관광지 정보가 아직 없어요.");
    }).catch(function (e) { fail("bento", e); });

    loadInto("festTrack", API.festivals({ region: region, rows: 12 }), "wide", "오늘부터 열리는 축제가 없어요.");
    loadInto("courseGrid", API.list({ region: region, type: "25", rows: 12 }), "", "여행코스 정보가 없어요.", 3);
    loadInto("foodGrid", API.list({ region: region, type: "39", rows: 12 }), "", "음식점 정보가 없어요.", 4);
    loadInto("stayGrid", API.list({ region: region, type: "32", rows: 12 }), "", "숙박 정보가 없어요.", 4);

    function loadInto(id, promise, cls, emptyMsg, max) {
      UI.track(promise).then(function (r) {
        if (!alive()) return;
        var items = withImage(r.items);
        if (items.length < (max || 1)) items = r.items;   // 사진 있는 곳이 적으면 전부
        if (max) items = items.slice(0, max);
        fill(id, items.map(function (it) { return UI.card(it, { cls: cls }); }).join(""), emptyMsg);
      }).catch(function (e) { fail(id, e); });
    }
    function fill(id, html, emptyMsg) {
      var box = document.getElementById(id);
      if (!box) return;
      box.innerHTML = html || UI.empty(emptyMsg);
      UI.reveal(box);
    }
    function fail(id, e) {
      if (!alive()) return;
      var box = document.getElementById(id);
      if (box) box.innerHTML = UI.errorBox(e.message);
    }

    function startSlides(list) {
      var wrap = document.getElementById("slides");
      var dots = document.getElementById("dots");
      var cap = document.getElementById("slideCap");
      if (!wrap || !list.length) return;
      wrap.innerHTML = list.map(function (it, i) {
        return '<div class="slide' + (i === 0 ? " on" : "") + '"><img src="' + U.esc(U.img(it.firstimage)) + '" alt="" onload="this.classList.add(\'loaded\')"></div>';
      }).join("");
      dots.innerHTML = list.map(function (_, i) {
        return '<button type="button" class="' + (i === 0 ? "on" : "") + '" data-i="' + i + '" aria-label="' + (i + 1) + '번째 사진"></button>';
      }).join("");
      var cur = 0;
      function go(n) {
        var slides = wrap.children;
        if (!slides.length) return;
        slides[cur].classList.remove("on");
        dots.children[cur].classList.remove("on");
        cur = (n + list.length) % list.length;
        slides[cur].classList.add("on");
        dots.children[cur].classList.add("on");
        var it = list[cur];
        cap.innerHTML = '<a href="#/place/' + encodeURIComponent(it.contentid) + '">' + U.icon("pin") + "<b>" + U.esc(it.title) + "</b><span>" + U.esc(U.sigungu(it.addr1)) + "</span>" + U.icon("arrow") + "</a>";
      }
      go(0);
      dots.addEventListener("click", function (e) {
        var b = e.target.closest("button");
        if (!b) return;
        go(+b.dataset.i);
        restart();
      });
      function restart() {
        clearInterval(slideTimer);
        if (!U.reduceMotion && list.length > 1) slideTimer = setInterval(function () {
          if (!document.getElementById("slides")) return clearInterval(slideTimer);
          go(cur + 1);
        }, 6000);
      }
      restart();
    }
  }

  window.HomeView = { render: render, leave: function () { clearInterval(slideTimer); } };
})();
