// 화면이 그려지기 전에 실행한다 (일반 스크립트로 head에서 실행).
// 1) 저장된 테마를 적용해 깜빡임을 막는다. 기본은 라이트(다크 사이드바 + 밝은 본문), 사용자가 고르면 다크.
// 2) 시작 화면: 사이트에 처음 들어올 때만(이 탭에서 처음이고, 사이트 안 링크로 열린 게 아닐 때) 로고 화면을 보여 준다.
// 3) 화면 전환: 사이트 안 링크를 누르면 본문 쪽에 막이 올라와 덮이고(로고·가는 곳 이름), 새 화면에서 막이 걷힌다.
//    모양은 app.css의 "시작 화면"·"화면 전환" 부분. 시작 화면은 누르거나 키를 누르면 바로 넘어간다.
(function () {
  var root = document.documentElement;
  try {
    if (localStorage.getItem("econova-theme") === "dark") root.dataset.theme = "dark";
  } catch (e) {
    // 저장소를 쓸 수 없으면 기본 테마
  }
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var store = {
    get: function (k) {
      try {
        return sessionStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    set: function (k, v) {
      try {
        if (v === null) sessionStorage.removeItem(k);
        else sessionStorage.setItem(k, v);
        return true;
      } catch (e) {
        return false;
      }
    },
  };

  // 이 탭에서 처음이고 밖에서 들어왔으면 시작 화면, 링크를 눌러 왔으면 막이 걷히는 전환
  var fromSite = false;
  try {
    fromSite = Boolean(document.referrer) && new URL(document.referrer).origin === location.origin;
  } catch (e) {
    // 주소를 읽지 못하면 밖에서 온 것으로 본다
  }
  var firstVisit = store.get("econova-splash") !== "1" && store.set("econova-splash", "1");
  var arriving = store.get("econova-transition");
  store.set("econova-transition", null);
  if (firstVisit && !fromSite) showSplash();
  else if (arriving !== null) showTransition("in", arriving);
  listenLinks();

  // ----- 시작 화면 -----
  function showSplash() {
    var MIN_MS = 2300; // 애니메이션이 한 바퀴 도는 시간
    var MAX_MS = 4500; // 화면이 늦게 열려도 이 이상은 붙잡지 않는다
    var started = Date.now();

    // 뒤 배경: 오른쪽 위로 올라가는 일봉 차트 (같은 모양이 나오도록 고정된 난수)
    var seed = 11;
    var rnd = function () {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    var W = 1200, H = 420, N = 34, step = W / N, v = 120, candles = "", points = [];
    for (var i = 0; i < N; i++) {
      var open = v;
      var close = Math.max(40, Math.min(H - 30, v + (rnd() - 0.36) * 42));
      var high = Math.max(open, close) + rnd() * 18;
      var low = Math.min(open, close) - rnd() * 18;
      var x = i * step + step / 2;
      candles +=
        '<g class="sp-candle ' + (close >= open ? "up" : "down") + '" style="animation-delay:' + (0.15 + i * 0.035).toFixed(3) + 's">' +
        '<line x1="' + x + '" x2="' + x + '" y1="' + (H - high) + '" y2="' + (H - low) + '"/>' +
        '<rect x="' + (x - step * 0.3) + '" y="' + (H - Math.max(open, close)) + '" width="' + step * 0.6 + '" height="' + Math.max(3, Math.abs(close - open)) + '" rx="1.5"/></g>';
      points.push(x.toFixed(1) + "," + (H - close).toFixed(1));
      v = close;
    }

    var tickers = ["KOSPI", "KOSDAQ", "S&P 500", "NASDAQ", "다우", "원/달러", "미 국채 10년", "WTI", "금", "비트코인", "니케이 225", "항셍"];
    var tape = "";
    for (var t = 0; t < 2; t++) {
      for (var k = 0; k < tickers.length; k++) tape += "<span>" + tickers[k] + "</span>";
    }

    var splash = document.createElement("div");
    splash.className = "splash";
    splash.setAttribute("aria-hidden", "true");
    splash.innerHTML =
      '<div class="sp-grid"></div>' +
      '<svg class="sp-chart" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="sp-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2dd4bf" stop-opacity=".28"/><stop offset="1" stop-color="#2dd4bf" stop-opacity="0"/></linearGradient></defs>' +
      '<polygon class="sp-area" points="' + points[0].split(",")[0] + "," + H + " " + points.join(" ") + " " + points[N - 1].split(",")[0] + "," + H + '" fill="url(#sp-fill)"/>' +
      candles +
      '<polyline class="sp-line" pathLength="1" points="' + points.join(" ") + '"/></svg>' +
      '<div class="sp-orb a"></div><div class="sp-orb b"></div>' +
      '<div class="sp-center">' +
      '<div class="sp-ring"></div>' +
      '<img class="sp-logo" src="/images/logo.webp" alt="">' +
      '<p class="sp-tag">국내외 주식 · 경제 정보를 한눈에</p>' +
      '<div class="sp-progress"><i></i></div>' +
      '<p class="sp-status"><span class="sp-pct">0</span>% <span class="sp-step">시세 불러오는 중</span></p>' +
      "</div>" +
      '<div class="sp-tape"><div class="sp-tape-track">' + tape + "</div></div>";
    root.appendChild(splash);
    root.classList.add("splash-on");

    // 진행률 숫자와 단계 문구
    var steps = [
      [0, "시세 불러오는 중"],
      [35, "차트 그리는 중"],
      [65, "뉴스 모으는 중"],
      [90, "거의 다 됐어요"],
    ];
    var pct = splash.querySelector(".sp-pct");
    var stepText = splash.querySelector(".sp-step");
    var done = false;
    var tick = function () {
      if (done) return;
      var p = Math.min(100, Math.round(((Date.now() - started) / MIN_MS) * 100));
      pct.textContent = p;
      for (var s = steps.length - 1; s >= 0; s--) {
        if (p >= steps[s][0]) {
          if (stepText.textContent !== steps[s][1]) stepText.textContent = steps[s][1];
          break;
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    var finish = function () {
      if (done) return;
      done = true;
      pct.textContent = "100";
      splash.classList.add("out");
      root.classList.remove("splash-on");
      root.classList.add("splash-enter");
      setTimeout(function () {
        splash.remove();
      }, 700);
      setTimeout(function () {
        root.classList.remove("splash-enter");
      }, 1300);
    };
    var loaded = false;
    window.addEventListener("load", function () {
      loaded = true;
      setTimeout(finish, Math.max(0, MIN_MS - (Date.now() - started)));
    });
    setTimeout(function () {
      if (!loaded) finish();
    }, MAX_MS);
    // 기다리기 싫으면 누르거나 아무 키나 눌러 넘어간다
    splash.addEventListener("click", finish);
    window.addEventListener("keydown", function onKey() {
      window.removeEventListener("keydown", onKey);
      finish();
    });
  }

  // ----- 화면 전환 -----
  // 가는 곳 이름 (주소 → 화면 이름)
  var PAGE_NAMES = {
    "/": "홈", "/index": "홈", "/stocks": "종목 시세", "/stock": "종목 상세", "/screener": "종목 찾기",
    "/news": "뉴스", "/indicators": "경제지표", "/events": "경제 일정", "/map": "경제 지도",
    "/portfolio": "포트폴리오", "/paper": "모의 투자", "/alerts": "알림",
    "/feed": "피드", "/user": "프로필", "/board": "게시판", "/post": "게시글", "/write": "글쓰기",
    "/login": "로그인", "/signup": "회원가입", "/forgot": "비밀번호 찾기", "/reset": "새 비밀번호",
    "/mypage": "마이페이지", "/terms": "이용약관", "/privacy": "개인정보 처리방침",
  };
  var PORTFOLIO_VIEWS = { history: "거래 기록", calendar: "투자 캘린더" };

  function destinationName(a, url) {
    var path = url.pathname.replace(/\.html$/, "");
    // 종목 링크는 종목 이름을 보여 준다
    var sym = a.querySelector(".sym-name");
    if (path === "/stock" && sym && sym.textContent.trim()) return sym.textContent.trim();
    if (path === "/portfolio") return PORTFOLIO_VIEWS[url.searchParams.get("view")] || "보유 종목";
    return PAGE_NAMES[path] || "ECONOVA";
  }

  var current = null;
  function showTransition(dir, name) {
    if (current) current.remove();
    var bars = "";
    for (var i = 0; i < 7; i++) bars += '<i style="animation-delay:' + (i * 0.07).toFixed(2) + 's"></i>';
    var pt = document.createElement("div");
    pt.className = "pt " + dir;
    pt.setAttribute("aria-hidden", "true");
    pt.innerHTML =
      '<div class="pt-panel"><div class="pt-grid"></div><div class="pt-orb"></div></div>' +
      '<div class="pt-edge"></div>' +
      '<div class="pt-core">' +
      '<div class="pt-mark"><span class="pt-spin"></span><img src="/images/logo-mark.webp" alt=""></div>' +
      '<div class="pt-text"><small>' + (dir === "out" ? "이동 중" : "도착") + '</small><strong></strong></div>' +
      '<div class="pt-bars">' + bars + "</div>" +
      "</div>";
    pt.querySelector("strong").textContent = name || "ECONOVA";
    root.appendChild(pt);
    current = pt;
    if (dir === "in") {
      root.classList.add("pt-enter");
      setTimeout(function () {
        pt.remove();
        if (current === pt) current = null;
        root.classList.remove("pt-enter");
      }, 900);
    }
    return pt;
  }

  function listenLinks() {
    // 사이트 안 링크를 누르면 막이 덮인 뒤 이동한다
    document.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
      var url = new URL(a.href, location.href);
      if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
      // 같은 화면 안의 이동(#…)이나 지금 화면 그대로면 전환 없이
      if (url.pathname === location.pathname && url.search === location.search) return;
      var name = destinationName(a, url);
      if (!store.set("econova-transition", name)) return; // 저장소를 못 쓰면 그냥 이동
      e.preventDefault();
      var pt = showTransition("out", name);
      setTimeout(function () {
        location.href = url.href;
      }, 320);
      // 이동이 안 되면(다운로드 등) 막을 걷는다
      setTimeout(function () {
        pt.remove();
        store.set("econova-transition", null);
      }, 4000);
    });
    // 뒤로 가기로 저장된 화면이 다시 보이면 남아 있는 막을 걷는다
    window.addEventListener("pageshow", function (e) {
      if (e.persisted && current) {
        current.remove();
        current = null;
        store.set("econova-transition", null);
      }
    });
  }
})();
