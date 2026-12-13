import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOgImageFinder, extractOgImage, isPublicHttpUrl } from "../server/og-image.js";
import { findRelatedStocks } from "../shared/news-related.js";

describe("기사 대표 사진 (og:image)", () => {
  it("공유용 사진 주소를 찾고, 상대 주소·http·HTML 문자를 바르게 바꾼다", () => {
    const page = "https://news.example.com/a/1";
    assert.equal(extractOgImage('<meta property="og:image" content="https://img.example.com/p.jpg?a=1&amp;b=2">', page), "https://img.example.com/p.jpg?a=1&b=2");
    assert.equal(extractOgImage("<meta content='/photo/1.jpg' property='og:image'>", page), "https://news.example.com/photo/1.jpg");
    assert.equal(extractOgImage('<meta property="og:image" content="http://img.example.com/x.png">', page), "https://img.example.com/x.png");
    assert.equal(extractOgImage('<meta name="twitter:image" content="https://img.example.com/t.png">', page), "https://img.example.com/t.png");
    // og:image가 있으면 twitter:image보다 먼저
    assert.equal(
      extractOgImage('<meta name="twitter:image" content="https://a.example.com/t.png"><meta property="og:image" content="https://a.example.com/o.png">', page),
      "https://a.example.com/o.png",
    );
    assert.equal(extractOgImage("<title>no image</title>", page), null);
    assert.equal(extractOgImage('<meta property="og:image" content="javascript:alert(1)">', page), null);
  });

  it("내부망·IP·이상한 주소로는 요청하지 않는다", () => {
    assert.ok(isPublicHttpUrl("https://www.yna.co.kr/view/AKR1"));
    for (const bad of ["http://localhost:3000/", "http://127.0.0.1/", "http://10.0.0.5/x", "http://[::1]/", "ftp://a.example.com/", "https://user:pw@a.example.com/", "https://intranet/", "https://a.example.com:8080/", "not a url"]) {
      assert.equal(isPublicHttpUrl(bad), false, bad);
    }
  });

  it("같은 기사는 한 번만 읽고, 다른 주소로 넘기면 따라가되 내부 주소로는 가지 않는다", async () => {
    const calls = [];
    const html = (img) => ({ ok: true, status: 200, headers: new Headers({ "content-type": "text/html" }), body: new Blob([`<head><meta property="og:image" content="${img}"></head>`]).stream() });
    const fetchImpl = async (url) => {
      calls.push(url);
      if (url === "https://a.example.com/r") return { ok: false, status: 302, headers: new Headers({ location: "https://b.example.com/final" }) };
      if (url === "https://a.example.com/evil") return { ok: false, status: 302, headers: new Headers({ location: "http://127.0.0.1/admin" }) };
      return html("https://img.example.com/1.jpg");
    };
    const finder = createOgImageFinder({ fetchImpl });
    const out = await finder.findMany(["https://a.example.com/r", "https://a.example.com/r", "https://a.example.com/evil", "http://localhost/x"]);
    assert.deepEqual(out, { "https://a.example.com/r": "https://img.example.com/1.jpg", "https://a.example.com/evil": null });
    assert.deepEqual([...calls].sort(), ["https://a.example.com/evil", "https://a.example.com/r", "https://b.example.com/final"]); // 동시에 읽으므로 순서는 보지 않는다
    await finder.find("https://a.example.com/r");
    assert.equal(calls.length, 3); // 기억해 둔 결과를 쓴다
  });
});

describe("기사에 나온 종목", () => {
  it("제목에 나온 종목을 먼저, 한글 별칭도 찾고, 없는 종목은 붙이지 않는다", () => {
    const names = (item) => findRelatedStocks(item).map((e) => e.name);
    assert.deepEqual(names({ title: "삼성전자, 4분기 실적 기대", summary: "SK하이닉스도 강세" }), ["삼성전자", "SK하이닉스"]);
    assert.deepEqual(names({ title: "애플 신제품 공개", summary: "" }), ["Apple"]);
    assert.deepEqual(names({ title: "Apple shares rise", summary: "" }), ["Apple"]);
    assert.deepEqual(names({ title: "Pineapple prices", summary: "" }), []);
    assert.deepEqual(names({ title: "코스피 하락 마감", summary: "외국인 매도" }), []);
  });
});
