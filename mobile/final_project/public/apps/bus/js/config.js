/*
 * 경기버스 도착 안내 설정.
 * API 인증키는 ECONOVA 서버(.env 의 BUS_SERVICE_KEY)에만 있고, 브라우저는 서버의 api/... 주소만 호출한다.
 */
window.BUS_CONFIG = {
  REFRESH_SECONDS: 60,
  // 첫 화면의 바로가기 정류장 { id: "9자리 정류소 ID", name: "보여 줄 이름" }
  FEATURED_STATIONS: [
    { id: "233000788", name: "장안대학 (36113)" },
    { id: "233000833", name: "장안대학 건너편 (36111)" },
  ],
};
