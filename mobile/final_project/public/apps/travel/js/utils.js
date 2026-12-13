// 공통 도우미 함수
(function () {
  "use strict";

  // 사진이 다 불러와지면 .loaded 를 붙여 서서히 나타나게 한다 (data-fade),
  // 사진을 못 불러오면 지운다 (data-drop).
  // 보안 정책(CSP) 때문에 onload="..." 같은 HTML 안의 이벤트는 쓸 수 없어서, 문서 전체에서 한 번에 처리한다.
  document.addEventListener("load", function (event) {
    var t = event.target;
    if (t && t.tagName === "IMG" && t.hasAttribute("data-fade")) t.classList.add("loaded");
  }, true);
  document.addEventListener("error", function (event) {
    var t = event.target;
    if (t && t.tagName === "IMG" && t.hasAttribute("data-drop")) t.remove();
  }, true);

  var ICON_PATHS = {
    mountain: "M14 6l-3.75 5 2.85 3.8-1.6 1.2C9.81 13.75 7 10 7 10l-6 8h22L14 6z",
    museum: "M12 2 2 7v2h20V7L12 2zM4 11v7h3v-7H4zm6.5 0v7h3v-7h-3zM17 11v7h3v-7h-3zM2 20v2h20v-2H2z",
    party: "M4 22l4.5-13L17 17.5 4 22zM14.5 2l1 2.5L18 5.5l-2.5 1L14.5 9l-1-2.5L11 5.5l2.5-1L14.5 2zM20 9l.7 1.6 1.6.7-1.6.7L20 13.6l-.7-1.6-1.6-.7 1.6-.7L20 9z",
    route: "M18 15a3 3 0 0 0-2.83 2H9a2 2 0 0 1 0-4h6a4 4 0 0 0 0-8H8.83A3 3 0 1 0 6 9a3 3 0 0 0 2.83-2H15a2 2 0 0 1 0 4H9a4 4 0 0 0 0 8h6.17A3 3 0 1 0 18 15z",
    bike: "M5 20.5A3.5 3.5 0 1 1 8.5 17 3.5 3.5 0 0 1 5 20.5zm14 0a3.5 3.5 0 1 1 3.5-3.5 3.5 3.5 0 0 1-3.5 3.5zM15 5a2 2 0 1 0-2-2 2 2 0 0 0 2 2zm-2.6 2.5L9 11l3 2v5h2v-6.4l-2.2-1.5 2.4-2.4 1.6 2.3H19V8h-2.2l-2.2-3.1a1.5 1.5 0 0 0-2.2-.4z",
    bed: "M7 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9a4 4 0 0 0-4-4z",
    bag: "M18 6h-2a4 4 0 0 0-8 0H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2zm-6-2a2 2 0 0 1 2 2h-4a2 2 0 0 1 2-2zm0 10a4 4 0 0 1-4-4h2a2 2 0 0 0 4 0h2a4 4 0 0 1-4 4z",
    food: "M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z",
    search: "M10 4a6 6 0 1 0 3.7 10.7l4.8 4.8 1.4-1.4-4.8-4.8A6 6 0 0 0 10 4zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8z",
    pin: "M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z",
    phone: "M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1L6.6 10.8z",
    globe: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm6.9 6h-2.95a15.6 15.6 0 0 0-1.38-3.56A8 8 0 0 1 18.9 8zM12 4.04A14 14 0 0 1 13.91 8h-3.82A14 14 0 0 1 12 4.04zM4.26 14a7.8 7.8 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26zm.82 2h2.95a15.6 15.6 0 0 0 1.38 3.56A8 8 0 0 1 5.08 16zm2.95-8H5.08a8 8 0 0 1 4.33-3.56A15.6 15.6 0 0 0 8.03 8zM12 19.96A14 14 0 0 1 10.09 16h3.82A14 14 0 0 1 12 19.96zM14.34 14H9.66a14.7 14.7 0 0 1 0-4h4.68a14.7 14.7 0 0 1 0 4zm.25 5.56A15.6 15.6 0 0 0 15.97 16h2.95a8 8 0 0 1-4.33 3.56zM16.36 14a16.5 16.5 0 0 0 0-4h3.38a7.8 7.8 0 0 1 0 4h-3.38z",
    calendar: "M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 16H5V10h14v10z",
    map: "M15 5.1 9 3 3 5v16l6-2.1 6 2.1 6-2V3l-6 2.1zM15 19l-6-2.1V5l6 2.1V19z",
    grid: "M3 3h8v8H3V3zm10 0h8v8h-8V3zM3 13h8v8H3v-8zm10 0h8v8h-8v-8z",
    close: "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z",
    arrow: "M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8-8-8z"
  };

  window.U = {
    // HTML로 넣기 전에 특수문자를 바꾼다
    esc: function (s) {
      return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    },

    // API 글에 섞인 <br>, <a> 같은 태그를 없애고 줄바꿈만 살린 안전한 HTML로 만든다
    richText: function (s) {
      if (!s) return "";
      var t = String(s).replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]*>/g, "");
      var box = document.createElement("textarea");
      box.innerHTML = t;
      t = box.value.replace(/\n{3,}/g, "\n\n").trim();
      return U.esc(t).replace(/\n/g, "<br>");
    },

    plain: function (s) {
      var box = document.createElement("textarea");
      box.innerHTML = String(s || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "");
      return box.value.replace(/\s+/g, " ").trim();
    },

    // homepage 값은 <a href="...">...</a> 꼴이라 주소만 꺼낸다
    firstUrl: function (s) {
      var m = String(s || "").match(/https?:\/\/[^\s"'<>]+/i);
      return m ? m[0] : "";
    },

    // 사진은 https 로 바꿔서 쓴다
    img: function (u) {
      if (!u) return "";
      return String(u).replace(/^http:\/\//i, "https://");
    },

    date: function (d) {
      d = String(d || "");
      return d.length === 8 ? d.slice(0, 4) + "." + d.slice(4, 6) + "." + d.slice(6, 8) : d;
    },
    shortDate: function (d) {
      d = String(d || "");
      return d.length === 8 ? Number(d.slice(4, 6)) + "." + Number(d.slice(6, 8)) : d;
    },
    today: function () {
      var t = new Date();
      return t.getFullYear() + String(t.getMonth() + 1).padStart(2, "0") + String(t.getDate()).padStart(2, "0");
    },

    num: function (n) { return Number(n || 0).toLocaleString("ko-KR"); },

    icon: function (name, cls) {
      return '<svg class="ic ' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + (ICON_PATHS[name] || "") + '"/></svg>';
    },

    // 주소에서 "경기도 가평군" → "가평군"
    sigungu: function (addr) {
      var p = String(addr || "").split(/\s+/);
      return p[1] || p[0] || "";
    },

    qs: function (obj) {
      var out = [];
      Object.keys(obj).forEach(function (k) {
        if (obj[k] !== "" && obj[k] != null) out.push(encodeURIComponent(k) + "=" + encodeURIComponent(obj[k]));
      });
      return out.join("&");
    },

    parseQs: function (s) {
      var o = {};
      String(s || "").replace(/^\?/, "").split("&").forEach(function (kv) {
        if (!kv) return;
        var i = kv.indexOf("=");
        var k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
        o[k] = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, " "));
      });
      return o;
    },

    reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches
  };
})();
