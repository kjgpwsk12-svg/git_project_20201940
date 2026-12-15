import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { MINI_APPS, gameCsp, importMapHash } from "../server/apps.js";
import { createMarketService } from "../server/market.js";
import { createApp } from "../server/server.js";

describe("Voxel World 게임 (/apps/game/)", () => {
  let server;
  let base;
  before(async () => {
    const app = createApp(createMarketService({}), {});
    await new Promise((resolve) => { server = app.listen(0, resolve); });
    base = `http://localhost:${server.address().port}`;
  });
  after(() => server.close());

  it("미니 프로젝트 목록에 들어 있다", () => {
    assert.ok(MINI_APPS.some((a) => a.id === "game" && a.href === "/apps/game/"));
  });

  it("importmap 해시는 줄바꿈(CRLF/LF)과 관계없이 같다", () => {
    const body = '\n{ "imports": { "three": "x" } }\n';
    const expected = `'sha256-${createHash("sha256").update(body).digest("base64")}'`;
    assert.equal(importMapHash(`<script type="importmap">${body}</script>`), expected);
    assert.equal(importMapHash(`<script type="importmap">${body.replace(/\n/g, "\r\n")}</script>`), expected);
    assert.equal(importMapHash("<p>없음</p>"), "");
  });

  it("게임 화면은 게임 전용 보안 정책과 이동 메뉴를 쓴다", async () => {
    const res = await fetch(`${base}/apps/game/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    const csp = res.headers.get("content-security-policy");
    assert.equal(csp, gameCsp());
    assert.match(csp, /script-src 'self' https:\/\/cdn\.jsdelivr\.net 'sha256-/);
    assert.ok(csp.includes(importMapHash(html)));
    assert.match(html, /\/apps\/app-nav\.js/);
  });

  it("게임 모듈 파일도 같은 정책으로 나간다", async () => {
    const res = await fetch(`${base}/apps/game/src/game.js`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-security-policy"), gameCsp());
  });

  it("다른 미니 프로젝트는 기존 정책 그대로다", async () => {
    const res = await fetch(`${base}/apps/weather/`);
    assert.match(res.headers.get("content-security-policy"), /script-src 'self' https:\/\/unpkg\.com/);
  });
});
