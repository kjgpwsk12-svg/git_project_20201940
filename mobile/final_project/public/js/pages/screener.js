// 종목 찾기(스크리너): 주요 종목의 상태(/api/snapshots)를 받아 조건에 맞는 종목만 보여준다.
// 조건은 주소(?preset=...&market=...)에 남겨 새로고침·공유해도 유지된다.
import { formatPercent, formatPrice, toneOf } from "/shared/format.js";
import { SCREENER_PRESETS, SORT_KEYS, screen } from "/shared/screener.js";
import { parseSymbolId } from "/shared/symbols.js";
import { api } from "../core/api.js";
import { $, el, fill, icon } from "../core/dom.js";
import { everyVisible } from "../core/quotes.js";
import { initShell } from "../core/shell.js";
import { fetchedText, showMessage, skeletonRows } from "../core/ui.js";

initShell();

const NUMBER_FIELDS = { rsiMin: "rsi-min", rsiMax: "rsi-max", changeMin: "change-min", changeMax: "change-max", minUpProbability: "up-min", minVolumeRatio: "volume-min" };
const params = new URLSearchParams(location.search);
const filters = {
  market: ["KR", "US"].includes(params.get("market")) ? params.get("market") : "all",
  presets: (params.get("preset") ?? "").split(",").filter((id) => SCREENER_PRESETS.some((p) => p.id === id)),
  bias: ["up", "down", "neutral"].includes(params.get("bias")) ? params.get("bias") : "all",
  ...Object.fromEntries(Object.keys(NUMBER_FIELDS).map((k) => [k, params.get(k) ?? ""])),
};
let sort = { key: "score", dir: -1 };
let rows = [];
let loadError = null;

const sortButtons = [...document.querySelectorAll(".th-sort")];
const marketTabs = [...document.querySelectorAll("#market-tabs button")];

/** 조건을 주소에 남긴다 (빈 값은 뺀다) */
function saveToUrl() {
  const p = new URLSearchParams();
  if (filters.market !== "all") p.set("market", filters.market);
  if (filters.presets.length) p.set("preset", filters.presets.join(","));
  if (filters.bias !== "all") p.set("bias", filters.bias);
  for (const k of Object.keys(NUMBER_FIELDS)) if (filters[k] !== "") p.set(k, filters[k]);
  history.replaceState(null, "", `${location.pathname}${p.size ? `?${p}` : ""}`);
}

// 빠른 조건 칩은 한 번만 만들고, 누를 때는 눌림 상태만 바꾼다 (다시 만들면 키보드 초점이 사라진다)
const presetButtons = SCREENER_PRESETS.map((p) =>
  el(
    "button",
    {
      class: "chip",
      type: "button",
      title: p.description,
      "data-preset": p.id,
      onclick: () => {
        filters.presets = filters.presets.includes(p.id) ? filters.presets.filter((x) => x !== p.id) : [...filters.presets, p.id];
        update();
      },
    },
    p.label,
  ),
);
fill($("presets"), presetButtons);

function drawControls() {
  marketTabs.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.market === filters.market)));
  presetButtons.forEach((b) => b.setAttribute("aria-pressed", String(filters.presets.includes(b.dataset.preset))));
  $("bias").value = filters.bias;
  for (const [k, id] of Object.entries(NUMBER_FIELDS)) $(id).value = filters[k];
  // 세부 조건을 쓰고 있으면 펼쳐 둔다
  if (filters.bias !== "all" || Object.keys(NUMBER_FIELDS).some((k) => filters[k] !== "")) $("more").open = true;
}

function update() {
  saveToUrl();
  drawControls();
  renderRows();
}

const pct = (ratio) => `${Math.round(ratio * 100)}%`;

function renderRows() {
  const value = SORT_KEYS[sort.key];
  // 값이 없는 종목은 정렬 방향과 상관없이 맨 뒤로
  const list = screen(rows, filters).sort((a, b) => {
    const va = value(a.snapshot);
    const vb = value(b.snapshot);
    if (va == null || vb == null) return (va == null) - (vb == null);
    return (va - vb) * sort.dir;
  });
  const active = filters.presets.map((id) => SCREENER_PRESETS.find((p) => p.id === id));
  $("result-count").textContent = rows.length ? `${rows.length}종목 중 ${list.length}종목` : "";

  sortButtons.forEach((b) => {
    const on = b.dataset.sort === sort.key;
    b.closest("th").setAttribute("aria-sort", on ? (sort.dir > 0 ? "ascending" : "descending") : "none");
    b.querySelector("svg")?.remove();
    const mark = icon(on && sort.dir > 0 ? "sortUp" : "sortDown", 12);
    if (!on) mark.classList.add("sort-idle");
    b.append(mark);
  });

  if (!list.length) {
    fill(
      $("rows"),
      el(
        "tr",
        {},
        el("td", { colspan: 8, class: "empty" }, rows.length
            ? `조건에 맞는 종목이 없어요.${active.length ? ` (${active.map((p) => p.label).join(" + ")})` : ""} 조건을 줄여 보세요.`
            : loadError
              ? "종목 상태를 불러오지 못했어요. 1분 뒤 다시 시도해요."
              : "불러오는 중…"),
      ),
    );
    return;
  }
  fill(
    $("rows"),
    list.map(({ id, name, snapshot: s }) => {
      const symbol = parseSymbolId(id);
      const href = `/stock?id=${encodeURIComponent(id)}`;
      const score = s.tally.up - s.tally.down;
      const tr = el(
        "tr",
        { onclick: (e) => e.target.closest("a") || (location.href = href) },
        el(
          "td",
          {},
          el(
            "a",
            { class: "sym", href },
            el("span", { class: `sym-logo ${symbol.market === "KR" ? "kr" : "us"}`, "aria-hidden": "true" }, name.slice(0, 1)),
            el("span", {}, el("span", { class: "sym-name" }, name), el("span", { class: "sym-code" }, `${formatPrice(s.price, symbol.market)} · ${symbol.code}`)),
          ),
        ),
        el("td", { class: `right num ${toneOf(s.changePercent ?? 0)}` }, s.changePercent === null ? "—" : formatPercent(s.changePercent)),
        el("td", { class: `right num ${s.rsi >= 70 ? "up" : s.rsi <= 30 ? "down" : ""}` }, s.rsi === null ? "—" : s.rsi.toFixed(0)),
        el("td", { class: "hide-sm" }, s.trend ? el("span", { class: `trend-bias ${s.trend.bias}` }, s.trend.name) : "—", s.trend?.breakout ? el("small", { class: "screener-break" }, s.trend.breakout === "above" ? " 돌파" : " 이탈") : null),
        el("td", { class: "right num hide-sm" }, s.trend ? pct(Math.max(0, Math.min(1, s.trend.position))) : "—"),
        el("td", { class: `right num hide-sm ${s.volumeRatio >= 2 ? "up" : ""}` }, s.volumeRatio === null ? "—" : `${s.volumeRatio.toFixed(1)}배`),
        el("td", { class: "right num" }, s.upProbability === null ? "—" : pct(s.upProbability)),
        el("td", { class: `right num hide-sm ${score > 0 ? "up" : score < 0 ? "down" : ""}` }, `${score > 0 ? "+" : ""}${score}`),
      );
      return tr;
    }),
  );
}

async function load() {
  try {
    const { results } = await api("/api/snapshots?ids=catalog");
    rows = results.filter((r) => r.snapshot);
    loadError = null;
    $("result-error").hidden = true;
    const any = results.find((r) => r.fetchedAt);
    $("result-time").replaceChildren(any ? fetchedText({ fetchedAt: any.fetchedAt, stale: false }) : "");
    renderRows();
  } catch (error) {
    loadError = error;
    showMessage($("result-error"), error.message);
    if (!rows.length) renderRows();
  }
}

// ----- 조작 -----

marketTabs.forEach((b) =>
  b.addEventListener("click", () => {
    filters.market = b.dataset.market;
    update();
  }),
);
$("bias").addEventListener("change", (e) => {
  filters.bias = e.target.value;
  update();
});
for (const [k, id] of Object.entries(NUMBER_FIELDS)) {
  $(id).addEventListener("input", (e) => {
    filters[k] = e.target.value.trim();
    saveToUrl();
    renderRows();
  });
}
sortButtons.forEach((b) =>
  b.addEventListener("click", () => {
    sort = sort.key === b.dataset.sort ? { key: sort.key, dir: -sort.dir } : { key: b.dataset.sort, dir: -1 };
    renderRows();
  }),
);
$("reset").addEventListener("click", () => {
  Object.assign(filters, { market: "all", presets: [], bias: "all", ...Object.fromEntries(Object.keys(NUMBER_FIELDS).map((k) => [k, ""])) });
  update();
});

fill($("rows"), skeletonRows(8, 8));
drawControls();
load();
everyVisible(60_000, load);
