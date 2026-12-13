// 사이트 설정: 관광 타입, 상세 정보 항목 이름, 기본 지역
window.CONFIG = {
  // 처음 열 때 보여 줄 지역 (법정동 시도 코드, 41 = 경기도)
  defaultRegion: "41",
  pageSize: 24,

  // 관광 타입 (contentTypeId)
  types: {
    "12": { label: "관광지", color: "#0f9d76", icon: "mountain" },
    "14": { label: "문화시설", color: "#6d5bd0", icon: "museum" },
    "15": { label: "축제·행사", color: "#e5484d", icon: "party" },
    "25": { label: "여행코스", color: "#0b84c6", icon: "route" },
    "28": { label: "레포츠", color: "#16a34a", icon: "bike" },
    "32": { label: "숙박", color: "#2f6fdb", icon: "bed" },
    "38": { label: "쇼핑", color: "#d9701e", icon: "bag" },
    "39": { label: "음식점", color: "#d83c7a", icon: "food" }
  },

  // 상세 소개(detailIntro2) 항목 → 화면에 보일 이름. 순서대로 보여 준다.
  introLabels: {
    "12": { usetime: "이용 시간", restdate: "쉬는 날", useseason: "이용 시기", expguide: "체험 안내", expagerange: "체험 연령", parking: "주차", chkbabycarriage: "유모차", chkpet: "반려동물", infocenter: "문의" },
    "14": { usetimeculture: "이용 시간", restdateculture: "쉬는 날", usefee: "요금", discountinfo: "할인", spendtime: "관람 시간", parkingculture: "주차", parkingfee: "주차 요금", chkbabycarriageculture: "유모차", chkpetculture: "반려동물", infocenterculture: "문의" },
    "15": { eventstartdate: "시작일", eventenddate: "종료일", playtime: "공연 시간", eventplace: "장소", usetimefestival: "요금", agelimit: "관람 연령", spendtimefestival: "소요 시간", bookingplace: "예매처", program: "프로그램", subevent: "부대 행사", sponsor1: "주최", sponsor1tel: "주최 연락처", sponsor2: "주관" },
    "25": { distance: "총 거리", taketime: "소요 시간", schedule: "일정" },
    "28": { openperiod: "개장 기간", usetimeleports: "이용 시간", restdateleports: "쉬는 날", usefeeleports: "요금", expagerangeleports: "이용 연령", reservation: "예약", parkingleports: "주차", parkingfeeleports: "주차 요금", chkpetleports: "반려동물", infocenterleports: "문의" },
    "32": { checkintime: "체크인", checkouttime: "체크아웃", roomcount: "객실 수", roomtype: "객실 유형", chkcooking: "취사", parkinglodging: "주차", subfacility: "부대시설", pickup: "픽업", refundregulation: "환불 규정", reservationlodging: "예약", infocenterlodging: "문의" },
    "38": { opentime: "영업 시간", restdateshopping: "쉬는 날", fairday: "장날", saleitem: "판매 품목", parkingshopping: "주차", restroom: "화장실", infocentershopping: "문의" },
    "39": { firstmenu: "대표 메뉴", treatmenu: "취급 메뉴", opentimefood: "영업 시간", restdatefood: "쉬는 날", packing: "포장", parkingfood: "주차", reservationfood: "예약", kidsfacility: "어린이 놀이방", infocenterfood: "문의" }
  },

  // 숙박 편의시설 (값이 "1"이면 있음)
  lodgingFacilities: { barbecue: "바비큐장", campfire: "캠프파이어", seminar: "세미나실", sports: "운동시설", sauna: "사우나", fitness: "피트니스", karaoke: "노래방", bicycle: "자전거 대여", publicbath: "공용 샤워실", publicpc: "공용 PC", beauty: "뷰티시설", beverage: "식음료장" },

  // 지도 배경 (키가 필요 없는 지도)
  tiles: {
    url: "https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",
    subdomains: "abc",
    attribution: "&copy; OpenStreetMap contributors, Humanitarian OSM Team"
  }
};
