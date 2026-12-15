// 미니 프로젝트 5개와 ECONOVA 를 서로 오가는 햄버거 메뉴.
// 각 사이트의 index.html 에 <script src="/apps/app-nav.js" defer></script> 한 줄만 넣으면
// 오른쪽 아래에 ☰ 버튼이 생기고, 누르면 사이트 목록 서랍이 열린다.
// 사이트를 추가하려면 아래 SITES 목록에 한 줄 추가 (서버의 server/apps.js MINI_APPS 와 같은 순서)
(function () {
  "use strict";

  var SITES = [
    { href: "/", icon: "📈", label: "ECONOVA", desc: "주식·경제 정보 메인", home: true },
    { href: "/apps/weather/", icon: "🌤️", label: "빠른 날씨", desc: "현재 위치·지역 날씨" },
    { href: "/apps/movie/", icon: "🎬", label: "무비노트", desc: "박스오피스·영화 정보" },
    { href: "/apps/bus/", icon: "🚌", label: "경기버스 도착 안내", desc: "정류장 버스 도착 정보" },
    { href: "/apps/travel/", icon: "🧳", label: "여행 안내", desc: "관광지·축제 정보" },
    { href: "/apps/game/", icon: "🌲", label: "Voxel World", desc: "마인크래프트풍 복셀 게임" }
  ];

  // 스타일 파일을 한 번만 불러온다
  var css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "/apps/app-nav.css";
  document.head.appendChild(css);

  // 요소를 만드는 짧은 도우미 (글자는 textContent 로 넣어 안전하게)
  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // 지금 보고 있는 사이트인지 (ECONOVA 홈은 /apps 밖 전체)
  function isCurrent(site) {
    var path = location.pathname;
    return site.home ? path.indexOf("/apps/") !== 0 : path.indexOf(site.href) === 0;
  }

  function build() {
    // 아래쪽 고정 메뉴(무비노트 모바일 탭 등)가 있으면 버튼을 그 위로 올린다
    if (document.querySelector(".bottom-nav")) document.documentElement.classList.add("eco-nav-raise");

    var button = make("button", "eco-nav-toggle");
    button.type = "button";
    button.setAttribute("aria-label", "다른 사이트로 이동하는 메뉴 열기");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", "eco-nav-panel");
    button.appendChild(make("span", "eco-nav-bars"));

    var backdrop = make("div", "eco-nav-backdrop");
    var panel = make("nav", "eco-nav-panel");
    panel.id = "eco-nav-panel";
    panel.setAttribute("aria-label", "사이트 이동");

    var head = make("div", "eco-nav-head");
    head.appendChild(make("strong", "", "사이트 이동"));
    var close = make("button", "eco-nav-close", "✕");
    close.type = "button";
    close.setAttribute("aria-label", "메뉴 닫기");
    head.appendChild(close);
    panel.appendChild(head);

    var list = make("ul", "eco-nav-list");
    SITES.forEach(function (site, i) {
      var item = make("li");
      if (site.home) item.className = "eco-nav-home";
      var link = make("a");
      link.href = site.href;
      link.style.setProperty("--i", String(i));
      if (isCurrent(site)) { link.setAttribute("aria-current", "page"); link.className = "is-current"; }
      link.appendChild(make("span", "eco-nav-icon", site.icon));
      var text = make("span", "eco-nav-text");
      text.appendChild(make("strong", "", site.label));
      text.appendChild(make("small", "", site.desc));
      link.appendChild(text);
      if (isCurrent(site)) link.appendChild(make("span", "eco-nav-badge", "보는 중"));
      item.appendChild(link);
      list.appendChild(item);
    });
    panel.appendChild(list);
    panel.appendChild(make("p", "eco-nav-foot", "ECONOVA 미니 프로젝트 모음"));

    function setOpen(open) {
      document.documentElement.classList.toggle("eco-nav-open", open);
      button.setAttribute("aria-expanded", String(open));
      button.setAttribute("aria-label", open ? "메뉴 닫기" : "다른 사이트로 이동하는 메뉴 열기");
      if (open) { var first = panel.querySelector("a"); if (first) first.focus(); } else button.focus();
    }
    button.addEventListener("click", function () { setOpen(button.getAttribute("aria-expanded") !== "true"); });
    close.addEventListener("click", function () { setOpen(false); });
    backdrop.addEventListener("click", function () { setOpen(false); });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && document.documentElement.classList.contains("eco-nav-open")) setOpen(false);
    });

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);
    document.body.appendChild(button);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
