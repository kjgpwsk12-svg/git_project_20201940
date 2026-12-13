// AI 뉴스 브리핑: 지금 뜬 기사들을 모아 핵심 흐름을 정리한 카드 (뉴스 화면·홈)
// 서버(/api/news-briefing)가 주제별로 30분마다 한 번 만들고 모두에게 같은 결과를 준다.
import { formatRelativeTime } from "/shared/format.js";
import { api, getStatus } from "../core/api.js";
import { el, fill } from "../core/dom.js";

let seq = 0;

/**
 * @param {HTMLElement} box 카드를 그릴 자리 (키가 없거나 데모 뉴스면 숨긴다)
 * @param {{ topic?: string, compact?: boolean, onRef?: (ref: { title: string, url: string | null }) => boolean }} [options]
 *   onRef: 근거 기사를 눌렀을 때. true를 돌려주면 링크 이동을 막는다 (예: 미리보기 창으로 열기)
 */
export async function renderBriefing(box, { topic = "all", compact = false, onRef } = {}) {
  const mine = ++seq;
  const status = await getStatus();
  if (!status?.aiLabel || !status.marketNewsLabel || status.marketNewsLabel === "데모 뉴스") {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.className = `briefing${compact ? " compact" : ""}`;
  const head = (time) =>
    el(
      "div",
      { class: "briefing-head" },
      el("span", { class: "briefing-badge" }, "AI 브리핑"),
      el("strong", {}, "지금 뉴스 한눈에"),
      time && el("small", {}, time),
    );
  fill(box, head(null), el("div", { class: "briefing-loading" }, el("span", { class: "skeleton" }), el("span", { class: "skeleton" }), el("span", { class: "skeleton short" })));

  try {
    const { available, briefing } = await api(`/api/news-briefing?topic=${encodeURIComponent(topic)}`);
    if (mine !== seq && !compact) return;
    if (!available || !briefing) {
      box.hidden = true;
      return;
    }
    const time = `기사 ${briefing.count}건 · ${formatRelativeTime(briefing.generatedAt)} 정리`;
    const refLink = (ref, i) =>
      el(
        "a",
        {
          class: "briefing-ref",
          href: ref.url ?? "#",
          title: ref.title,
          onclick: (e) => {
            if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
            if (onRef?.(ref)) e.preventDefault();
          },
        },
        String(i + 1),
      );
    const points = compact ? briefing.points.slice(0, 3) : briefing.points;
    fill(
      box,
      head(time),
      briefing.headline && el("p", { class: "briefing-headline" }, briefing.headline),
      el(
        "ol",
        { class: "briefing-points" },
        points.map((p) =>
          el(
            "li",
            {},
            el("span", {}, p.text),
            p.refs.length > 0 && el("span", { class: "briefing-refs", "aria-label": "근거 기사" }, p.refs.map(refLink)),
          ),
        ),
      ),
      !compact &&
        briefing.themes.length > 0 &&
        el(
          "dl",
          { class: "briefing-themes" },
          briefing.themes.map((t) => el("div", {}, el("dt", {}, t.name), el("dd", {}, t.line))),
        ),
      el("p", { class: "briefing-note" }, `${status.aiLabel}가 기사 제목과 요약만 보고 정리했어요. 틀릴 수 있으니 숫자 번호의 근거 기사로 확인하세요.`),
    );
  } catch (error) {
    if (mine !== seq && !compact) return;
    fill(box, head(null), el("p", { class: "briefing-error" }, error.message || "브리핑을 만들지 못했어요."));
  }
}
