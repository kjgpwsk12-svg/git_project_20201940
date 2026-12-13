// AI 분석 카드: 경제 동향·전망(뉴스 화면), 종목 뉴스 요약(종목 화면)
// 서버가 Gemini로 만든 결과를 보여 준다. 키가 없거나 기사가 데모면 카드를 숨긴다.
import { formatRelativeTime } from "/shared/format.js";
import { api, getStatus } from "../core/api.js";
import { el, fill } from "../core/dom.js";

const STATUS_TONE = { 상승: "up", 하락: "down", 혼조: "mixed", 안정: "calm", 불확실: "warn" };
const TONE_CLASS = { 긍정: "up", 부정: "down", 혼재: "mixed", 중립: "calm" };

/** 근거 기사 번호 링크. onRef가 true를 돌려주면 (예: 미리보기로 열었으면) 이동하지 않는다 */
function refLinks(refs, onRef) {
  if (!refs?.length) return null;
  return el(
    "span",
    { class: "briefing-refs", "aria-label": "근거 기사" },
    refs.map((ref, i) =>
      el(
        "a",
        {
          class: "briefing-ref",
          href: ref.url ?? "#",
          title: ref.title,
          target: "_blank",
          rel: "noopener noreferrer",
          onclick: (e) => {
            if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
            if (onRef?.(ref)) e.preventDefault();
          },
        },
        String(i + 1),
      ),
    ),
  );
}

const loading = (text) =>
  el("div", { class: "ai-loading" }, el("span", { class: "skeleton" }), el("span", { class: "skeleton" }), el("span", { class: "skeleton short" }), el("small", { class: "muted" }, text));

const head = (badge, title, meta) =>
  el("div", { class: "ai-card-head" }, el("span", { class: "briefing-badge" }, badge), el("h2", { class: "ai-card-title" }, title), meta && el("small", {}, meta));

// ----- 경제 동향·전망 -----

/**
 * @param {HTMLElement} box
 * @param {{ onRef?: (ref: { title: string, url: string | null }) => boolean }} [options]
 */
export async function renderOutlook(box, { onRef } = {}) {
  const status = await getStatus();
  if (!status?.aiLabel || !status.marketNewsLabel || status.marketNewsLabel === "데모 뉴스") {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  fill(box, head("AI 분석", "경제 동향과 앞으로의 흐름"), loading("AI가 분야별 뉴스와 경제 지표를 읽고 정리하는 중이에요… (10초 정도 걸려요)"));
  try {
    const { available, outlook: o } = await api("/api/economy-outlook");
    if (!available || !o) {
      box.hidden = true;
      return;
    }
    const meta = `기사 ${o.count}건${o.indicators.length ? ` · 경제 지표 ${o.indicators.length}개` : ""} · ${formatRelativeTime(o.generatedAt)} 분석`;
    fill(
      box,
      head("AI 분석", "경제 동향과 앞으로의 흐름", meta),
      o.headline && el("p", { class: "ai-headline" }, o.headline),
      o.summary.length > 0 && el("ul", { class: "ai-bullets" }, o.summary.map((t) => el("li", {}, t))),

      o.areas.length > 0 &&
        el(
          "section",
          { class: "ai-block" },
          el("h3", {}, "분야별 동향"),
          el(
            "div",
            { class: "ai-areas" },
            o.areas.map((a) =>
              el(
                "article",
                { class: "ai-area" },
                el("div", { class: "ai-area-head" }, el("strong", {}, a.name), a.status && el("span", { class: `ai-status ${STATUS_TONE[a.status] ?? "calm"}` }, a.status)),
                el("p", {}, a.text, refLinks(a.refs, onRef)),
              ),
            ),
          ),
        ),

      (o.outlook.base || o.outlook.upside.length || o.outlook.downside.length) &&
        el(
          "section",
          { class: "ai-block" },
          el("h3", {}, "앞으로의 흐름"),
          o.outlook.base && el("p", { class: "ai-base" }, o.outlook.base),
          el(
            "div",
            { class: "ai-scenarios" },
            o.outlook.upside.length > 0 &&
              el("div", { class: "ai-scenario up" }, el("h4", {}, "좋아질 수 있는 요인"), el("ul", {}, o.outlook.upside.map((t) => el("li", {}, t)))),
            o.outlook.downside.length > 0 &&
              el("div", { class: "ai-scenario down" }, el("h4", {}, "위험 요인"), el("ul", {}, o.outlook.downside.map((t) => el("li", {}, t)))),
          ),
        ),

      o.watch.length > 0 &&
        el(
          "section",
          { class: "ai-block" },
          el("h3", {}, "앞으로 지켜볼 것"),
          el("ul", { class: "ai-watch" }, o.watch.map((w) => el("li", {}, el("strong", {}, w.what), w.why && el("span", {}, w.why)))),
        ),

      el(
        "p",
        { class: "briefing-note" },
        `${status.aiLabel}가 최신 기사와 공식 경제 지표(FRED·한국은행)를 보고 정리한 내용이에요. 전망은 가능성일 뿐 예측이 맞는다는 보장이 없고, 투자 권유가 아니에요. 1시간마다 새로 분석해요.`,
      ),
    );
  } catch (error) {
    fill(box, head("AI 분석", "경제 동향과 앞으로의 흐름"), el("p", { class: "briefing-error" }, error.message || "분석을 만들지 못했어요."));
  }
}

// ----- 종목 뉴스 요약 -----

/**
 * @param {HTMLElement} box
 * @param {string} id 종목 id (예: KR.005930)
 * @param {string} name 종목 이름
 */
export async function renderStockNews(box, id, name) {
  const status = await getStatus();
  if (!status?.aiLabel) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  fill(box, head("AI 요약", `${name} 최근 뉴스`), loading("AI가 이 종목의 최근 기사를 읽고 정리하는 중이에요…"));
  try {
    const { available, summary: s, source } = await api(`/api/stocks/${encodeURIComponent(id)}/news-summary`);
    if (!available) {
      box.hidden = true;
      return;
    }
    if (!s) {
      fill(box, head("AI 요약", `${name} 최근 뉴스`), el("p", { class: "briefing-error" }, "정리할 만한 최근 기사가 부족해요."));
      return;
    }
    fill(
      box,
      head("AI 요약", `${name} 최근 뉴스`, `${source ?? "뉴스"} 기사 ${s.count}건 · ${formatRelativeTime(s.generatedAt)} 정리`),
      el(
        "div",
        { class: "ai-tone-row" },
        el("span", { class: `ai-status ${TONE_CLASS[s.tone] ?? "calm"}` }, `뉴스 분위기: ${s.tone}`),
        s.toneReason && el("span", { class: "muted sm" }, s.toneReason),
      ),
      s.headline && el("p", { class: "ai-headline" }, s.headline),
      el("ol", { class: "briefing-points" }, s.points.map((p) => el("li", {}, el("span", {}, p.text), refLinks(p.refs)))),
      s.watch.length > 0 &&
        el("section", { class: "ai-block" }, el("h3", {}, "앞으로 지켜볼 것"), el("ul", { class: "ai-bullets" }, s.watch.map((t) => el("li", {}, t)))),
      el(
        "p",
        { class: "briefing-note" },
        `${status.aiLabel}가 최근 기사 제목과 요약을 보고 정리했어요. 화면의 다른 뉴스 목록과 따로 모은 실제 최신 기사예요. 틀릴 수 있으니 번호의 근거 기사로 확인하고, 투자 판단의 근거로 쓰지 마세요.`,
      ),
    );
  } catch (error) {
    fill(box, head("AI 요약", `${name} 최근 뉴스`), el("p", { class: "briefing-error" }, error.message || "요약을 만들지 못했어요."));
  }
}
