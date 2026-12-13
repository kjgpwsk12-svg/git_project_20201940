// 서버(/api/...)를 통해 관광정보를 가져온다. 인증키는 서버에만 있다.
(function () {
  "use strict";

  var memo = {};

  function call(name, params) {
    var url = "api/" + name + "?" + U.qs(params || {});   // 상대 주소: /apps/travel/api/... (ECONOVA 서버가 중계)
    if (memo[url]) return memo[url];
    memo[url] = fetch(url)
      .then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) throw new Error(j.error || "데이터를 불러오지 못했어요.");
          return j;
        });
      })
      .catch(function (e) {
        delete memo[url];   // 실패한 요청은 다음에 다시 시도
        throw e;
      });
    return memo[url];
  }

  window.API = {
    regions: function () { return call("ldongCode2", { numOfRows: 30 }); },
    sigungus: function (region) { return call("ldongCode2", { lDongRegnCd: region, numOfRows: 100 }); },

    // 목록. 사진이 있는 곳을 먼저 보려면 arrange=Q (사진 있는 것 중 수정일순)
    list: function (o) {
      var p = {
        lDongRegnCd: o.region, lDongSignguCd: o.sigungu, contentTypeId: o.type,
        arrange: o.arrange || "Q", numOfRows: o.rows || CONFIG.pageSize, pageNo: o.page || 1
      };
      if (o.keyword) { p.keyword = o.keyword; return call("searchKeyword2", p); }
      return call("areaBasedList2", p);
    },

    festivals: function (o) {
      return call("searchFestival2", {
        lDongRegnCd: o.region, lDongSignguCd: o.sigungu, eventStartDate: o.from || U.today(),
        arrange: o.arrange || "Q", numOfRows: o.rows || 12, pageNo: o.page || 1
      });
    },

    nearby: function (x, y, rows) {
      return call("locationBasedList2", { mapX: x, mapY: y, radius: 5000, arrange: "Q", numOfRows: rows || 12 });
    },

    common: function (id) { return call("detailCommon2", { contentId: id }); },
    intro: function (id, type) { return call("detailIntro2", { contentId: id, contentTypeId: type }); },
    info: function (id, type) { return call("detailInfo2", { contentId: id, contentTypeId: type }); },
    images: function (id) { return call("detailImage2", { contentId: id, imageYN: "Y", numOfRows: 30 }); }
  };
})();
