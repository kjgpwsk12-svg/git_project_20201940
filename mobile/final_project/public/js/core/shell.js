// 앱 골격: 사이드바(로고, 메뉴, 장 운영 상태, 계정), 상단바(검색, 날짜, 테마 스위치), 데모 안내, 푸터.
// 각 페이지는 #sidebar, #topbar, #footer 자리만 두고 initShell()을 호출한다.
import { describeSessionChange, marketStatus, nextSessionChange } from "/shared/market-hours.js";
import { getStatus } from "./api.js";
import { alertBell, startAlertRunner } from "./alerts.js";
import { getMyProfile, getSupabase, signOut } from "./auth.js";
import { $, el, icon } from "./dom.js";
import { createSearch } from "./search.js";

/**
 * 메뉴: 큰 메뉴 7개. 하위 메뉴가 있는 큰 메뉴는 마우스를 올리거나 키보드로 들어가면 옆에 하위 메뉴가 뜬다.
 * 지금 보고 있는 화면이 속한 큰 메뉴는 하위 메뉴를 펼쳐 둔다. 큰 메뉴를 누르면 첫 하위 메뉴로 간다.
 * match: 이 메뉴로 표시할 다른 주소 (예: 종목 상세는 "종목 시세")
 */
export const MENU = [
  { label: "홈", icon: "home", href: "/" },
  {
    label: "주식",
    icon: "candles",
    items: [
      { href: "/stocks", label: "종목 시세", icon: "candles", match: ["/stocks", "/stock"] },
      { href: "/screener", label: "종목 찾기", icon: "filter" },
    ],
  },
  {
    label: "뉴스·경제",
    icon: "news",
    items: [
      { href: "/news", label: "뉴스", icon: "news" },
      { href: "/indicators", label: "경제지표", icon: "chart" },
      { href: "/events", label: "경제 일정", icon: "clock" },
      { href: "/map", label: "경제 지도", icon: "map" },
    ],
  },
  {
    label: "포트폴리오",
    icon: "briefcase",
    // 포트폴리오 한 화면의 세 보기(?view=)를 하위 메뉴로 둔다
    items: [
      { href: "/portfolio", label: "보유 종목", icon: "briefcase", view: "holdings" },
      { href: "/portfolio?view=history", label: "거래 기록", icon: "board", view: "history" },
      { href: "/portfolio?view=calendar", label: "투자 캘린더", icon: "calendar", view: "calendar" },
    ],
  },
  {
    label: "내 투자",
    icon: "wallet",
    items: [
      { href: "/paper", label: "모의 투자", icon: "wallet" },
      { href: "/alerts", label: "알림", icon: "bell" },
    ],
  },
  {
    label: "커뮤니티",
    icon: "users",
    items: [
      { href: "/feed", label: "피드", icon: "users", match: ["/feed", "/user"] },
      { href: "/board", label: "게시판", icon: "board", match: ["/board", "/post", "/write"] },
    ],
  },
  {
    // 따로 만든 웹 프로젝트 5개 (public/apps/, 서버 설정은 server/apps.js)
    label: "미니 프로젝트",
    icon: "link",
    items: [
      { href: "/apps/weather/", label: "빠른 날씨", icon: "sun" },
      { href: "/apps/movie/", label: "무비노트", icon: "star" },
      { href: "/apps/bus/", label: "경기버스 도착 안내", icon: "clock" },
      { href: "/apps/travel/", label: "여행 안내", icon: "map" },
      { href: "/apps/game/", label: "Voxel World", icon: "cube" },
    ],
  },
];

/** ECONOVA 로고 이미지 (흰 글자, 어두운 바탕용) */
export function logoImage(height = 30) {
  return el("img", { src: "/images/logo.webp", alt: "ECONOVA", height, style: `height:${height}px;width:auto;display:block` });
}

const currentPath = () => location.pathname.replace(/\.html$/, "");

function isCurrent(item) {
  const path = currentPath();
  if (item.href === "/") return path === "/" || path === "/index";
  // 같은 화면의 보기(?view=)로 나뉜 메뉴: 주소의 view가 같아야 한다 (없으면 첫 보기)
  if (item.view) {
    const views = MENU.flatMap((m) => m.items ?? []).filter((i) => i.view && i.href.split("?")[0] === item.href.split("?")[0]);
    const view = new URLSearchParams(location.search).get("view");
    const shown = views.some((i) => i.view === view) ? view : views[0].view;
    return path === item.href.split("?")[0] && shown === item.view;
  }
  return (item.match ?? [item.href]).some((p) => path === p);
}

export function initShell() {
  renderSidebar();
  renderTopbar();
  renderFooter();
  // 데이터 출처는 푸터에만 표시한다 (데모 안내 배너는 쓰지 않음)
  getStatus().then((s) => {
    const source = $("data-source");
    if (s && source) source.textContent = `시세: ${s.marketLabel}`;
  });
  renderAccount();
  if ($("topbar")) startAlertRunner();
  // 화면 배너 오른쪽 아래 로고
  document.querySelectorAll("[data-hero-logo]").forEach((slot) => slot.replaceChildren(logoImage(26)));
}

// ----- 사이드바 -----

/** 다른 화면이 메뉴 표시를 바꿀 때 (예: 같은 글 화면이지만 피드 글이면 "피드") */
export function setCurrentNav(href) {
  const sidebar = $("sidebar");
  if (!sidebar) return;
  sidebar.querySelectorAll("[aria-current]").forEach((a) => a.removeAttribute("aria-current"));
  sidebar.querySelectorAll(".nav-entry.is-current").forEach((li) => li.classList.remove("is-current"));
  const link = sidebar.querySelector(`.nav-sub a[href="${href}"]`) ?? sidebar.querySelector(`.nav-entry > a[href="${href}"]`);
  if (!link) return;
  link.setAttribute("aria-current", "page");
  const entry = link.closest(".nav-entry");
  entry?.classList.add("is-current");
  const now = entry?.querySelector(".nav-now");
  if (now) now.textContent = link.textContent;
}

function renderSidebar() {
  const sidebar = $("sidebar");
  if (!sidebar) return;
  sidebar.className = "sidebar";

  const entries = MENU.map((menu, i) => {
    if (!menu.items) {
      const on = isCurrent(menu);
      return el(
        "li",
        { class: `nav-entry${on ? " is-current" : ""}` },
        el("a", { class: "nav-item", href: menu.href, "aria-current": on ? "page" : null }, icon(menu.icon, 18), menu.label),
      );
    }
    const current = menu.items.find(isCurrent);
    const subId = `nav-sub-${i}`;
    const parent = el(
      "a",
      { class: "nav-item", href: menu.items[0].href, "aria-controls": subId },
      icon(menu.icon, 18),
      el("span", { class: "nav-text" }, menu.label, el("small", { class: "nav-now" }, current?.label ?? "")),
      el("span", { class: "nav-chevron" }, icon("chevronRight", 14)),
    );
    const sub = el(
      "ul",
      { class: "nav-sub", id: subId, "aria-label": `${menu.label} 메뉴` },
      el("li", { class: "nav-sub-title", "aria-hidden": "true" }, menu.label),
      ...menu.items.map((item) =>
        el("li", {}, el("a", { href: item.href, "aria-current": isCurrent(item) ? "page" : null }, icon(item.icon, 16), item.label)),
      ),
    );
    const li = el("li", { class: `nav-entry has-sub${current ? " is-current" : ""}` }, parent, sub);
    attachFlyout(li, parent, sub);
    return li;
  });

  const status = el("div", { class: "market-status" });
  const drawStatus = () => {
    status.replaceChildren(
      ...["KR", "US"].map((market) => {
        const s = marketStatus(market);
        return el(
          "div",
          { class: "status-row", title: `${s.detail} · 공휴일 미반영` },
          el("span", {}, el("span", { class: `status-dot ${s.state}` }), el("strong", {}, market === "KR" ? "한국" : "미국")),
          el("span", { class: "status-text" }, s.label, el("small", {}, describeSessionChange(nextSessionChange(market)))),
        );
      }),
    );
  };
  drawStatus();
  setInterval(drawStatus, 30_000);

  sidebar.replaceChildren(
    el("a", { class: "brand", href: "/", "aria-label": "ECONOVA 홈" }, logoImage(30)),
    el("nav", { class: "nav", "aria-label": "주 메뉴" }, el("ul", { class: "nav-list" }, ...entries)),
    el("div", { class: "sidebar-foot" }, status, el("div", { id: "side-account" })),
  );
}

/**
 * 하위 메뉴 띄우기: 마우스를 올리거나 키보드 초점이 들어오면 큰 메뉴 오른쪽에 붙여 띄운다.
 * 사이드바 메뉴 목록은 스크롤 영역이라 잘리지 않도록 화면 기준(fixed)으로 위치를 잡는다.
 * 지금 화면이 속한 큰 메뉴는 이미 펼쳐져 있어 띄우지 않고, 서랍 메뉴(좁은 화면)에서는 모두 펼쳐 둔다.
 */
const drawerMode = () => matchMedia("(max-width: 960px)").matches;
function attachFlyout(li, parent, sub) {
  let timer = null;
  const open = () => {
    if (drawerMode() || li.classList.contains("is-current")) return;
    clearTimeout(timer);
    document.querySelectorAll(".nav-entry.flyout-open").forEach((other) => other !== li && other.classList.remove("flyout-open"));
    li.classList.add("flyout-open");
    const rect = parent.getBoundingClientRect();
    sub.style.left = `${rect.right + 6}px`;
    // 화면 아래로 넘치면 위로 올린다
    sub.style.top = `${Math.max(8, Math.min(rect.top - 6, innerHeight - sub.offsetHeight - 8))}px`;
  };
  // 큰 메뉴에서 하위 메뉴로 마우스를 옮기는 사이에 닫히지 않게 조금 기다린다
  const close = (delay = 150) => {
    clearTimeout(timer);
    timer = setTimeout(() => li.classList.remove("flyout-open"), delay);
  };
  li.addEventListener("mouseenter", open);
  li.addEventListener("mouseleave", () => close());
  li.addEventListener("focusin", open);
  li.addEventListener("focusout", (e) => {
    if (!li.contains(e.relatedTarget)) close(0);
  });
  li.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && li.classList.contains("flyout-open")) {
      close(0);
      parent.focus();
    }
  });
}

function toggleSidebar(open) {
  const sidebar = $("sidebar");
  const button = document.querySelector(".menu-btn");
  sidebar.classList.toggle("open", open);
  button?.setAttribute("aria-expanded", String(open));
  document.querySelector(".scrim")?.remove();
  if (open) {
    document.body.append(el("div", { class: "scrim", onclick: () => toggleSidebar(false) }));
    sidebar.querySelector("a")?.focus();
  }
}

// ----- 상단바 -----

const isDark = () => document.documentElement.dataset.theme === "dark";

function renderTopbar() {
  const topbar = $("topbar");
  if (!topbar) return;
  topbar.className = "topbar";

  const knob = el("span", { class: "knob" });
  const themeSwitch = el("button", { class: "theme-switch", type: "button", role: "switch" }, knob);
  const drawTheme = () => {
    knob.replaceChildren(icon(isDark() ? "moon" : "sun", 13));
    themeSwitch.setAttribute("aria-checked", String(isDark()));
    themeSwitch.setAttribute("aria-label", "다크 모드");
  };
  themeSwitch.addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    if (next === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem("econova-theme", next);
    } catch {
      // 저장하지 못해도 현재 화면에는 적용된다
    }
    drawTheme();
    window.dispatchEvent(new CustomEvent("themechange"));
  });
  drawTheme();

  const clock = createClock();

  topbar.replaceChildren(
    el("a", { class: "sr-only", href: "#main" }, "본문으로 건너뛰기"),
    el(
      "button",
      {
        class: "icon-btn menu-btn",
        type: "button",
        "aria-label": "메뉴 열기",
        "aria-expanded": "false",
        "aria-controls": "sidebar",
        onclick: () => toggleSidebar(!$("sidebar").classList.contains("open")),
      },
      icon("menu", 18),
    ),
    createSearch(),
    el("div", { class: "topbar-actions" }, clock, alertBell(), themeSwitch, el("div", { id: "account", style: "display:flex;gap:4px" })),
  );

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && $("sidebar")?.classList.contains("open")) toggleSidebar(false);
  });
}

/**
 * 상단바 시계: 서울 날짜·시각(초 단위)과 뉴욕 시각. 마우스를 올리면 두 시장의 개장·마감까지 남은 시간.
 * 시세의 "기준 시각"과 비교하기 쉽게 서울 시각을 크게 보여준다.
 */
function createClock() {
  const fmt = (timeZone, options) => new Intl.DateTimeFormat("ko-KR", { timeZone, ...options });
  const seoulDate = fmt("Asia/Seoul", { month: "numeric", day: "numeric", weekday: "short" });
  const seoulTime = fmt("Asia/Seoul", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const nyTime = fmt("America/New_York", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dayOf = (timeZone) => fmt(timeZone, { day: "numeric" });
  const nyDay = dayOf("America/New_York");
  const seoulDay = dayOf("Asia/Seoul");

  const date = el("span", { class: "clock-date" });
  const time = el("strong", { class: "clock-time num" });
  const ny = el("span", { class: "clock-ny num" });
  const box = el("div", { class: "clock" }, date, time, ny);
  const tick = () => {
    const now = new Date();
    date.textContent = seoulDate.format(now);
    time.textContent = seoulTime.format(now);
    ny.textContent = `뉴욕 ${nyTime.format(now)}${nyDay.format(now) !== seoulDay.format(now) ? " (전날)" : ""}`;
  };
  const describe = () => {
    const lines = ["KR", "US"].map((m) => `${m === "KR" ? "한국" : "미국"} ${marketStatus(m).label} · ${describeSessionChange(nextSessionChange(m))}`);
    box.title = lines.join("\n");
    box.setAttribute("aria-label", `서울 시각 (${lines.join(", ")})`);
  };
  tick();
  describe();
  // 초가 바뀌는 순간에 맞춰 1초마다 갱신
  setTimeout(() => {
    tick();
    setInterval(tick, 1000);
  }, 1000 - (Date.now() % 1000));
  setInterval(describe, 30_000);
  return box;
}

/** 계정: 사이드바 아래 프로필, 상단바 로그아웃 버튼 */
async function renderAccount() {
  const side = $("side-account");
  const top = $("account");
  const client = await getSupabase();
  if (!client) return;

  const draw = async (user) => {
    if (!user) {
      const next = encodeURIComponent(location.pathname + location.search);
      side?.replaceChildren(
        el(
          "div",
          { class: "side-auth" },
          el("a", { class: "login", href: `/login?next=${next}` }, "로그인"),
          el("a", { class: "signup", href: "/signup" }, "회원가입"),
        ),
      );
      top?.replaceChildren();
      return;
    }
    const profile = await getMyProfile().catch(() => null);
    const name = profile?.nickname ?? "내 계정";
    side?.replaceChildren(
      el(
        "a",
        { class: "profile", href: "/mypage", title: "마이페이지" },
        el("span", { class: "avatar", "aria-hidden": "true" }, name.slice(0, 1)),
        el("span", {}, el("span", { class: "profile-name" }, name), el("span", { class: "profile-sub" }, profile?.role === "admin" ? "관리자" : "마이페이지")),
      ),
    );
    top?.replaceChildren(
      el("a", { class: "icon-btn", href: "/mypage", "aria-label": "마이페이지", title: "마이페이지" }, icon("user", 17)),
      el(
        "button",
        {
          class: "icon-btn",
          type: "button",
          "aria-label": "로그아웃",
          title: "로그아웃",
          onclick: async () => {
            await signOut();
            location.href = "/";
          },
        },
        icon("logout", 17),
      ),
    );
    window.dispatchEvent(new CustomEvent("profileloaded", { detail: profile }));
  };

  const { data } = await client.auth.getSession();
  await draw(data.session?.user ?? null);
  client.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") draw(session?.user ?? null);
  });
}

// ----- 푸터 -----

function renderFooter() {
  const footer = $("footer");
  if (!footer) return;
  footer.className = "footer";
  footer.replaceChildren(
    el("p", {}, el("span", { id: "data-source" }), " · 이 사이트의 정보는 참고용이며 투자 권유가 아닙니다. 시세는 지연되거나 부정확할 수 있습니다."),
    el(
      "p",
      { class: "footer-links" },
      el("span", {}, "© ECONOVA"),
      el("a", { href: "https://www.tradingview.com/", target: "_blank", rel: "noopener noreferrer" }, "차트: TradingView Lightweight Charts™"),
      el("a", { href: "/terms" }, "이용약관"),
      el("a", { href: "/privacy" }, "개인정보 처리방침"),
    ),
  );
}
