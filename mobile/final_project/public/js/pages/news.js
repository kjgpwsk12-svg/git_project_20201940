// 뉴스: 주제별 시장 뉴스, 키워드 검색, 기사 저장(북마크)
import { NEWS_TOPICS, cleanNewsQuery, findTopic } from "/shared/news-topics.js";
import { formatRelativeTime } from "/shared/format.js";
import { api, getStatus } from "../core/api.js";
import { getSupabase, getUser, koreanError } from "../core/auth.js";
import { $, el, icon } from "../core/dom.js";
import { initShell } from "../core/shell.js";
import { renderBriefing } from "../components/news-briefing.js";
import { renderOutlook } from "../components/ai-insights.js";
import { attachThumbnails, openNewsPreview, previewOnClick } from "../components/news-preview.js";
import { showMessage, showToast, skeletonItems } from "../core/ui.js";

initShell();

const TOPIC_ICON = { kr: "candles", us: "chart", macro: "clock", company: "briefcase", fx: "refresh", commodity: "logo" };
const params = new URLSearchParams(location.search);
const state = {
  topic: findTopic(params.get("topic")).id,
  q: cleanNewsQuery(params.get("q")),
  items: [],
  saved: new Map(), // news_url → bookmark id
  // 기사 저장 가능 여부. 네이버 검색 결과는 약관상 저장·캐싱이 제한되어 끄고, 데모 기사는 원문 링크가 없어 끈다.
  canSave: false,
};
const loginHref = `/login?next=${encodeURIComponent("/news")}`;
const searchInput = $("q");
searchInput.value = state.q;

// ----- 주제 탭과 검색 -----

const tabs = NEWS_TOPICS.map((t) =>
  el("button", { type: "button", role: "tab", "aria-selected": String(t.id === state.topic && !state.q), dataset: { topic: t.id }, onclick: () => update({ topic: t.id, q: "" }) }, t.label),
);
$("topics").replaceChildren(...tabs);

$("search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  update({ q: cleanNewsQuery(searchInput.value) });
});
searchInput.addEventListener("search", () => !searchInput.value && state.q && update({ q: "" }));

function update(next) {
  Object.assign(state, next);
  searchInput.value = state.q;
  const url = new URL(location.href);
  url.search = "";
  if (state.topic !== "all" && !state.q) url.searchParams.set("topic", state.topic);
  if (state.q) url.searchParams.set("q", state.q);
  history.replaceState(null, "", url);
  load();
}

// ----- 목록 -----

/** 브리핑의 근거 기사를 누르면 목록에 있는 기사는 미리보기로 연다 */
function openRef(ref) {
  const item = state.items.find((n) => n.url && n.url === ref.url);
  if (!item) return false;
  openNewsPreview(item, { list: state.items, sourceLabel: state.source ?? "뉴스 검색" });
  return true;
}

async function load() {
  // 검색 중이 아니면 주제별 AI 브리핑을 함께 보여 준다
  if (state.q) $("briefing").hidden = true;
  else renderBriefing($("briefing"), { topic: state.topic, onRef: openRef });
  tabs.forEach((t) => t.setAttribute("aria-selected", String(!state.q && t.dataset.topic === state.topic)));
  const list = $("news");
  list.setAttribute("aria-busy", "true");
  list.replaceChildren(...skeletonItems(5));
  try {
    const query = state.q ? `q=${encodeURIComponent(state.q)}` : `topic=${state.topic}`;
    const data = await api(`/api/market-news?${query}`);
    $("list-error").hidden = true;
    if (!data.available) {
      list.replaceChildren(el("li", { class: "empty" }, "뉴스 공급자가 설정되지 않았어요."));
      return;
    }
    state.items = data.value;
    const label = state.q ? `“${state.q}” 검색 결과 ${data.value.length}건` : `${findTopic(state.topic).label} · ${data.value.length}건`;
    const time = new Date(data.fetchedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
    // 갱신에 실패해 이전 결과를 보여 줄 때는 숨기지 않고 알린다
    $("list-meta").textContent = `${label} · ${data.stale ? `갱신 실패, ${time} 결과` : `${time} 기준`}`;
    $("list-meta").classList.toggle("up", Boolean(data.stale));
    render();
  } catch (error) {
    showMessage($("list-error"), `뉴스를 불러오지 못했어요. ${error.message}`);
    list.replaceChildren();
  } finally {
    list.removeAttribute("aria-busy");
  }
}

function render() {
  const list = $("news");
  if (!state.items.length) {
    list.replaceChildren(
      el(
        "li",
        { class: "empty" },
        el("p", {}, state.q ? "검색 결과가 없어요. 다른 키워드로 찾아보세요." : "이 주제의 뉴스가 아직 없어요."),
        state.q && el("button", { class: "btn outline sm empty-action", type: "button", onclick: () => update({ q: "" }) }, "검색 지우기"),
      ),
    );
    return;
  }
  list.replaceChildren(...state.items.map(newsItem));
  // 언론사 공유용 사진을 찾아 썸네일을 채운다 (못 찾으면 아이콘 그대로)
  attachThumbnails([...list.querySelectorAll(".news-thumb[data-url]")].map((thumb) => ({ url: thumb.dataset.url, thumb })));
}

// 기사를 누르면 이 사이트 안에서 미리보기를 먼저 보여 준다 (원문은 미리보기의 "원문 보기"로)
previewOnClick($("news"), (a) => state.items[Number(a.dataset.news)], () => ({
  list: state.items,
  sourceLabel: state.source ?? "뉴스 검색",
}));

function newsItem(n, index) {
  const saved = n.url && state.saved.has(n.url);
  // 링크는 원문 주소 그대로 두어 Ctrl+클릭·새 탭 열기는 원문으로 간다. 그냥 누르면 미리보기
  const title = el("a", { class: "news-title", href: n.url ?? "#", "data-news": index }, n.title);
  return el(
    "li",
    { class: "news-item" },
    el(
      "a",
      { class: `news-thumb t-${n.topic ?? "all"}`, href: n.url ?? "#", "data-news": index, "data-url": n.url ?? null, tabindex: "-1", "aria-hidden": "true" },
      icon(TOPIC_ICON[n.topic] ?? "news", 20),
    ),
    el(
      "div",
      { class: "news-main" },
      title,
      n.summary && el("p", { class: "news-summary" }, n.summary),
      el("p", { class: "news-meta" }, n.category && el("span", { class: "news-cat" }, n.category), el("span", {}, n.source), el("time", { datetime: n.publishedAt }, formatRelativeTime(n.publishedAt))),
    ),
    state.canSave &&
    el(
      "button",
      {
        class: "icon-btn save-btn",
        type: "button",
        "aria-pressed": String(Boolean(saved)),
        "aria-label": saved ? `${n.title} 저장 취소` : `${n.title} 저장`,
        title: n.url ? (saved ? "저장 취소" : "저장") : "원문 링크가 없는 예시 기사는 저장할 수 없어요",
        disabled: !n.url,
        onclick: () => toggleSave(n),
      },
      icon("bookmark", 17),
    ),
  );
}

// ----- 저장한 뉴스 (bookmarks 테이블, kind = news) -----

let client = null;
let user = null;

async function loadSaved() {
  const box = $("saved");
  client = await getSupabase();
  user = client ? await getUser() : null;
  if (!user) {
    box.replaceChildren(el("li", { class: "empty" }, el("a", { class: "link", href: loginHref }, "로그인"), "하면 기사를 저장해 두고 다시 볼 수 있어요."));
    return;
  }
  const { data, error } = await client
    .from("bookmarks")
    .select("id, news_url, news_title, news_source, news_published_at, created_at")
    .eq("kind", "news")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    box.replaceChildren(el("li", { class: "empty" }, `불러오지 못했어요. ${koreanError(error)}`));
    return;
  }
  state.saved = new Map(data.map((b) => [b.news_url, b.id]));
  $("saved-meta").textContent = `${data.length}건`;
  box.replaceChildren(
    ...(data.length
      ? data.map((b) =>
          el(
            "li",
            {},
            el("a", { href: b.news_url, target: "_blank", rel: "noopener noreferrer" }, el("strong", {}, b.news_title), el("small", {}, [b.news_source, b.news_published_at && formatRelativeTime(b.news_published_at)].filter(Boolean).join(" · "))),
            el("button", { class: "icon-btn", type: "button", "aria-label": `${b.news_title} 저장 취소`, onclick: () => removeSaved(b.id, b.news_url) }, icon("x", 14)),
          ),
        )
      : [el("li", { class: "empty" }, "저장한 기사가 없어요. 기사 오른쪽의 저장 버튼을 눌러 보세요.")]),
  );
  render();
}

async function toggleSave(n) {
  if (!user) return (location.href = loginHref);
  const existing = state.saved.get(n.url);
  if (existing) return removeSaved(existing, n.url);
  const { error } = await client.from("bookmarks").insert({
    kind: "news",
    news_url: n.url,
    news_title: n.title.slice(0, 300),
    news_source: n.source,
    news_published_at: n.publishedAt,
  });
  if (error && !/duplicate key/i.test(error.message)) return showToast(koreanError(error));
  showToast("기사를 저장했어요");
  loadSaved();
}

async function removeSaved(id, url) {
  const { error } = await client.from("bookmarks").delete().eq("id", id);
  if (error) return showToast(koreanError(error));
  state.saved.delete(url);
  showToast("저장을 취소했어요");
  loadSaved();
}

// ----- 데모 안내: 실제 기사가 아니라는 사실은 숨기지 않는다 -----

const status = await getStatus();
applyStatus(status);
load();
// AI 경제 동향·전망 (근거 기사가 목록에 있으면 미리보기로 연다)
renderOutlook($("outlook"), { onRef: openRef });
if (state.canSave) loadSaved();

function applyStatus(s) {
  const note = $("demo-note");
  if (s?.marketNewsLabel === "데모 뉴스") {
    note.hidden = false;
    note.textContent = "지금 보이는 뉴스는 화면 확인용 예시예요. 서버 .env에 네이버 뉴스 검색 API 키를 넣으면 실제 기사로 바뀌어요.";
  } else if (s?.marketNewsLabel) {
    // 네이버 검색 결과임을 밝힌다 (검색 API 이용 조건)
    $("source-note").textContent = `기사 목록은 ${s.marketNewsLabel} 결과예요. 기사를 누르면 요약을 먼저 보여 주고, 전체 기사는 "원문 보기"로 언론사 사이트에서 읽어요.`;
    state.source = s.marketNewsLabel;
  }
  if (s && !s.marketNewsCached) {
    $("refresh-note").textContent = "화면을 열거나 주제를 바꿀 때마다 새로 가져와요. (검색 결과는 서버에 보관하지 않아요)";
  }
  state.canSave = Boolean(s?.marketNewsCached && s.marketNewsLabel !== "데모 뉴스");
  $("saved-panel").hidden = !state.canSave;
  if (!state.canSave && s?.marketNewsLabel && s.marketNewsLabel !== "데모 뉴스") {
    $("save-note").hidden = false;
  }
}
