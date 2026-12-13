// 뉴스 썸네일과 미리보기 창 (뉴스 화면·홈에서 함께 쓴다)
// - 썸네일: 서버(/api/news-images)가 찾아 준 언론사 공유용 사진. 없으면 원래 아이콘을 그대로 둔다.
// - 미리보기: 기사를 누르면 사이트를 떠나지 않고 사진·제목·요약·관련 종목·같은 주제 기사를 보여 주고,
//   전체 기사는 "원문 보기"로 언론사 사이트에서 읽는다 (기사 본문은 언론사 저작물이라 가져오지 않는다).
import { formatRelativeTime } from "/shared/format.js";
import { findRelatedStocks } from "/shared/news-related.js";
import { symbolId } from "/shared/symbols.js";
import { api, getStatus } from "../core/api.js";
import { el, fill, icon } from "../core/dom.js";
import { showToast } from "../core/ui.js";

const images = new Map(); // 기사 주소 → 사진 주소 | null

/** 아직 모르는 기사들의 사진 주소를 한 번에 물어본다 */
async function lookup(urls) {
  const need = [...new Set(urls.filter((u) => u && !images.has(u)))];
  if (need.length) {
    try {
      const { images: found } = await api("/api/news-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: need }),
      });
      for (const u of need) images.set(u, found?.[u] ?? null);
    } catch {
      // 사진은 꾸밈이라 실패해도 아이콘으로 둔다 (다음에 다시 물어볼 수 있게 기록하지 않음)
    }
  }
}

function imageEl(src, className) {
  const img = el("img", { class: className, src, alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
  // 언론사가 외부 표시를 막았거나 사진이 없어졌으면 지우고 아이콘을 다시 보이게 한다
  img.addEventListener("error", () => {
    img.parentElement?.classList.remove("has-img");
    img.remove();
  });
  img.addEventListener("load", () => img.parentElement?.classList.add("img-ready"));
  return img;
}

/**
 * 목록의 썸네일 칸에 사진을 채운다.
 * @param {{ url: string | null, thumb: HTMLElement }[]} entries
 */
export async function attachThumbnails(entries) {
  await lookup(entries.map((e) => e.url));
  for (const { url, thumb } of entries) {
    const src = url && images.get(url);
    if (!src || !thumb.isConnected || thumb.querySelector("img")) continue;
    thumb.classList.add("has-img");
    thumb.append(imageEl(src, "news-img"));
  }
}

// ----- 미리보기 창 -----

let dialog = null;
let returnFocus = null;

function ensureDialog() {
  if (dialog) return dialog;
  dialog = el("dialog", { class: "news-preview", "aria-labelledby": "np-title" });
  // 바깥(배경)을 누르면 닫는다
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("np-open");
    returnFocus?.focus?.();
  });
  document.body.append(dialog);
  return dialog;
}

const absoluteTime = (iso) =>
  new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(iso));

/**
 * @param {{ title: string, summary?: string, url?: string | null, source?: string, publishedAt: string, topic?: string | null, category?: string | null }} item
 * @param {{ list?: typeof item[], icon?: string, sourceLabel?: string }} [options]
 *   list: 같은 화면의 다른 기사 (같은 주제 기사 추천에 쓴다)
 */
let openSeq = 0;

export function openNewsPreview(item, { list = [], icon: iconName = "news", sourceLabel = "네이버 뉴스 검색" } = {}) {
  const d = ensureDialog();
  const seq = ++openSeq;
  if (!d.open) returnFocus = document.activeElement;
  const src = item.url ? images.get(item.url) : null;
  const related = findRelatedStocks(item);
  const sameTopic = list
    .filter((n) => n !== item && n.url !== item.url && (item.topic ? n.topic === item.topic : true))
    .slice(0, 4);

  const hero = el("div", { class: "np-hero" }, el("span", { class: "np-hero-icon", "aria-hidden": "true" }, icon(iconName, 40)));
  if (src) {
    hero.classList.add("has-img");
    hero.append(imageEl(src, "np-img"));
  }

  const body = el(
    "div",
    { class: "np-body" },
    el(
      "p",
      { class: "np-meta" },
      item.category && el("span", { class: "news-cat" }, item.category),
      item.source && el("strong", {}, item.source),
      el("time", { datetime: item.publishedAt, title: absoluteTime(item.publishedAt) }, `${absoluteTime(item.publishedAt)} · ${formatRelativeTime(item.publishedAt)}`),
    ),
    el("h2", { class: "np-title", id: "np-title" }, item.title),
    item.url && el("section", { class: "np-ai", hidden: true, "aria-live": "polite" }),
    el(
      "div",
      { class: "np-snippet" },
      item.summary && el("p", { class: "np-summary" }, item.summary),
      el("p", { class: "np-note" }, `요약은 ${sourceLabel} 결과로 받은 기사 앞부분이에요. 전체 기사와 사진의 저작권은 언론사에 있어요.`),
    ),
    related.length > 0 &&
      el(
        "section",
        { class: "np-section" },
        el("h3", {}, "기사에 나온 종목"),
        el(
          "div",
          { class: "np-stocks" },
          related.map((entry) =>
            el(
              "a",
              { class: "chip", href: `/stock?id=${encodeURIComponent(symbolId(entry.symbol))}` },
              entry.name,
              el("small", {}, entry.symbol.code),
            ),
          ),
        ),
      ),
    sameTopic.length > 0 &&
      el(
        "section",
        { class: "np-section" },
        el("h3", {}, item.topic ? "같은 주제의 다른 기사" : "다른 기사"),
        el(
          "ul",
          { class: "np-more" },
          sameTopic.map((n) =>
            el(
              "li",
              {},
              el(
                "button",
                { type: "button", onclick: () => openNewsPreview(n, { list, icon: iconName, sourceLabel }) },
                el("span", {}, n.title),
                el("small", {}, [n.source, formatRelativeTime(n.publishedAt)].filter(Boolean).join(" · ")),
              ),
            ),
          ),
        ),
      ),
  );

  const actions = el(
    "div",
    { class: "np-actions" },
    item.url
      ? el("a", { class: "btn primary", href: item.url, target: "_blank", rel: "noopener noreferrer" }, "원문 보기", icon("external", 15), el("span", { class: "sr-only" }, " (새 창)"))
      : el("span", { class: "muted sm" }, "예시 기사라 원문이 없어요."),
    item.url &&
      el(
        "button",
        {
          class: "btn ghost",
          type: "button",
          onclick: async () => {
            try {
              await navigator.clipboard.writeText(item.url);
              showToast("기사 링크를 복사했어요");
            } catch {
              showToast("링크를 복사하지 못했어요");
            }
          },
        },
        "링크 복사",
      ),
    el("button", { class: "btn ghost", type: "button", onclick: () => d.close() }, "닫기"),
  );

  fill(
    d,
    el("button", { class: "icon-btn np-close", type: "button", "aria-label": "닫기", onclick: () => d.close() }, icon("x", 18)),
    hero,
    body,
    actions,
  );
  if (!d.open) {
    d.showModal();
    document.documentElement.classList.add("np-open");
  }
  d.scrollTop = 0;
  d.querySelector(".np-close").focus();
  if (item.url) loadAiSummary(d.querySelector(".np-ai"), d.querySelector(".np-snippet"), item, seq);
}

/** AI 요약: 기사 본문을 서버가 읽어 Gemini로 요약한다. 키가 없으면 아무것도 하지 않는다 */
async function loadAiSummary(box, snippet, item, seq) {
  const status = await getStatus();
  if (!status?.aiLabel || seq !== openSeq) return;
  const head = el("h3", { class: "np-ai-head" }, el("span", { class: "np-ai-badge" }, "AI 요약"), el("small", {}, `${status.aiLabel}가 기사 본문을 읽고 만들었어요`));
  box.hidden = false;
  fill(box, head, el("div", { class: "np-ai-loading" }, el("span", { class: "skeleton" }), el("span", { class: "skeleton" }), el("span", { class: "skeleton short" }), el("small", { class: "muted" }, "기사를 읽고 요약하는 중…")));
  try {
    const { summary } = await api("/api/news-summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: item.url, title: item.title, altUrl: item.altUrl ?? null }),
    });
    if (seq !== openSeq) return; // 그사이 다른 기사를 열었다
    if (!summary) {
      fill(box, head, el("p", { class: "np-ai-empty" }, "이 기사는 본문을 읽지 못해 AI 요약을 만들지 못했어요. 아래 요약과 원문을 확인해 주세요."));
      return;
    }
    fill(
      box,
      head,
      summary.oneLine && el("p", { class: "np-ai-one" }, summary.oneLine),
      el("ul", { class: "np-ai-points" }, summary.points.map((p) => el("li", {}, p))),
      summary.numbers?.length > 0 &&
        el(
          "dl",
          { class: "np-ai-numbers" },
          summary.numbers.map((n) => el("div", {}, el("dt", {}, n.label), el("dd", {}, n.value))),
        ),
      summary.context && el("p", { class: "np-ai-context" }, el("strong", {}, "왜 중요할까요 "), summary.context),
      el("p", { class: "np-ai-note" }, "AI 요약은 틀릴 수 있어요. 중요한 내용은 원문으로 확인하세요. 투자 판단의 근거로 쓰지 마세요."),
    );
    // AI 요약이 있으면 잘린 검색 요약은 접어 둔다
    snippet.hidden = true;
  } catch (error) {
    if (seq !== openSeq) return;
    fill(box, head, el("p", { class: "np-ai-empty" }, error.message || "AI 요약을 만들지 못했어요."));
  }
}

/**
 * 기사 링크를 누르면 미리보기를 연다. Ctrl·Shift·가운데 버튼 클릭은 원래대로 새 탭에서 원문을 연다.
 * @param {HTMLElement} container 기사 링크들이 든 목록
 * @param {(a: HTMLAnchorElement) => object | undefined} itemFor 링크 → 기사
 */
export function previewOnClick(container, itemFor, options) {
  container.addEventListener("click", (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest("a[data-news]");
    if (!a || !container.contains(a)) return;
    const item = itemFor(a);
    if (!item) return;
    e.preventDefault();
    openNewsPreview(item, typeof options === "function" ? options() : options);
  });
}
