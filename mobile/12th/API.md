# 사용하는 API 정리 (경기도 버스, 공공데이터포털)

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 |
| `css/style.css` | 디자인 |
| `js/config.js` | API 키 (`.gitignore`에 있어 커밋되지 않음) |
| `js/config.example.js` | 키 없는 견본. 다른 컴퓨터에서는 `config.js`로 복사해 키를 넣는다 |
| `js/api.js` | API 호출·응답 정리·오류 처리 |
| `js/map.js` | 주변 정류장 카드의 지도 (Leaflet) |
| `js/app.js` | 화면 동작 |

## API

주소는 `https://apis.data.go.kr/6410000/{서비스}/{기능}?serviceKey=키&format=json&…`

| 서비스 | 기능 | 파라미터 | 화면 |
|---|---|---|---|
| `busstationservice/v2` | `getBusStationListv2` | `keyword` | 정류장 검색 |
| | `getBusStationAroundListv2` | `x`(경도), `y`(위도) | 주변 정류장 |
| | `busStationInfov2` | `stationId` | 정류장 좌표·이름 |
| | `getBusStationViaRouteListv2` | `stationId` | 지나는 노선 |
| `busarrivalservice/v2` | `getBusArrivalListv2` | `stationId` | 도착 시간 |
| `buslocationservice/v2` | `getBusLocationListv2` | `routeId` | 운행 중인 버스 위치 |

노선 조회 API(`busrouteservice`)는 사용하지 않는다. 그래서 노선 번호 검색, 노선 경로, 전체 정류장 순서는 없다.

## 주의할 점

- 호출 한도는 응답 헤더 기준 하루 1,000번. 60초마다 새로고침하고, 탭을 보고 있지 않으면 멈춘다.
- 버스위치 API는 좌표 대신 정류장 ID를 준다. 정류장 좌표를 따로 조회하고 브라우저에 저장해 둔다.
  그래서 지도의 버스는 "지금 지나는 정류장" 위치에 표시된다.
- 결과가 하나면 배열이 아니라 객체로 온다. 빈 값은 `""`로 온다. 결과 없음은 `resultCode: 4`.
- `stateCd`(0 교차로 통과, 1 도착, 2 출발)와 `lowPlate`(1 저상)의 뜻은 공식 문서로 확인하지 못했다.
- 주변 정류장 조회는 반경을 지정하지 않는다(2026-11-27 호출에서는 약 500m 안의 결과가 왔다).
- 이름에 `(미정차)`가 붙은 정류장은 목록에서 뺀다.
- 정적 웹페이지라 키가 브라우저에서 보인다. 공개 배포하려면 서버에 키를 두어야 한다.

## 지도

Leaflet + OpenStreetMap (지도 키 필요 없음).
파일로 바로 열면(`file://`) openstreetmap.de 지도를 사용한다.
