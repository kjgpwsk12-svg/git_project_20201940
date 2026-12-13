// 앱 전체에서 공유하는 설정 값 모음 (수정이 필요하면 이 파일만 고치면 된다)
const APP_CONFIG = {
  // 사용할 날씨 제공자 이름 (weatherProvider.js 의 WEATHER_PROVIDERS 키와 같아야 한다)
  weatherProvider: "openMeteo",

  // 시간대별 예보에 보여줄 시간 개수
  hourlyCount: 24,

  // 일별 예보 일수
  dailyCount: 7,

  // 위치를 잡지 못했을 때(권한 거부·실패·미지원) 대신 보여줄 기본 지역 (우리집).
  // 다른 곳으로 바꾸려면 이름과 좌표만 고치면 된다 (날씨는 동 단위 대략 좌표면 충분하다)
  defaultPlace: {
    name: "역북동",
    description: "경기도 용인시 처인구 · 기본 지역",
    latitude: 37.240,
    longitude: 127.195
  },

  // 위치 정보를 기다릴 최대 시간(밀리초)
  locationTimeoutMs: 8000,

  // 장소 검색 시 가져올 최대 결과 개수
  searchResultCount: 6,

  // 최근 검색 장소를 저장할 최대 개수
  recentPlaceLimit: 6,

  // 화면에 표시할 안내 문구 모음 (문구 수정/다국어 확장 시 여기만 변경)
  messages: {
    loading: "날씨를 불러오는 중입니다...",
    locating: "현재 위치를 확인하는 중입니다...",
    // {place} 자리에 기본 지역 이름이 들어간다
    locationDenied: "위치 권한이 꺼져 있어 기본 지역({place}) 날씨를 보여드려요. 다른 곳은 검색해 보세요.",
    locationUnsupported: "이 브라우저는 위치 정보를 지원하지 않아 기본 지역({place}) 날씨를 보여드려요.",
    locationFailed: "현재 위치를 확인하지 못해 기본 지역({place}) 날씨를 보여드려요.",
    weatherFailed: "날씨 정보를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.",
    searchEmpty: "검색어를 입력해 주세요.",
    searchNoResult: "검색 결과가 없습니다. 다른 이름으로 검색해 보세요.",
    searchFailed: "검색 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
    airUnavailable: "대기질 정보를 불러오지 못했습니다."
  }
};
