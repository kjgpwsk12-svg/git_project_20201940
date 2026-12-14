/*
 * API 키 설정 — 공공데이터포털(data.go.kr)의 "일반 인증키".
 * config.js는 .gitignore에 있어 커밋되지 않습니다. 다만 브라우저에서는 키가 보입니다.
 * 다른 컴퓨터에서는 config.example.js를 config.js로 복사하고 키를 넣으세요.
 */
window.BUS_CONFIG = {
  SERVICE_KEY: "여기에_일반_인증키를_넣으세요",
  REFRESH_SECONDS: 60,
  // 첫 화면의 바로가기 정류장 { id: "9자리 정류소 ID", name: "보여 줄 이름" }
  FEATURED_STATIONS: [
    { id: "233000788", name: "장안대학 (36113)" },
    { id: "233000833", name: "장안대학 건너편 (36111)" },
  ],
};
