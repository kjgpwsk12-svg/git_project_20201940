/*
 * 경기도 버스 공공데이터 API 모듈 — 화면 코드(app.js)는 이 파일의 BusAPI만 부릅니다.
 * 일반 <script>로 불러옵니다. index.html을 파일로 바로 열어도 동작합니다.
 */
(function () {
  "use strict";

  const ROOT = "https://apis.data.go.kr/6410000";
  const TIMEOUT_MS = 10000;
  const STATION = "busstationservice/v2";
  const ARRIVAL = "busarrivalservice/v2";
  const LOCATION = "buslocationservice/v2";

  /* 노선 유형(routeTypeCd) → 표시 이름·색 묶음 */
  const ROUTE_TYPES = {
    11: ["직행좌석", "express"], 12: ["좌석", "seat"], 13: ["일반", "normal"],
    14: ["광역급행", "express"], 15: ["따복", "normal"], 16: ["경기순환", "express"],
    21: ["농어촌 직행", "express"], 22: ["농어촌 좌석", "seat"], 23: ["농어촌 일반", "normal"],
    30: ["마을", "village"], 41: ["시외 고속", "intercity"], 42: ["시외 좌석", "intercity"],
    43: ["시외 일반", "intercity"], 51: ["공항 리무진", "airport"], 52: ["공항 좌석", "airport"],
    53: ["공항 일반", "airport"],
  };
  const CROWDED = { 1: "여유", 2: "보통", 3: "혼잡", 4: "매우 혼잡" };
  const STATES = { 0: "교차로 통과", 1: "정류소 도착", 2: "정류소 출발" };

  class BusApiError extends Error {
    constructor(message, kind) {
      super(message);
      this.name = "BusApiError";
      this.kind = kind; // "key" | "limit" | "network" | "server"
    }
  }

  /* API는 같은 칸에 숫자, 숫자 문자열, ""를 섞어 보낸다 */
  const num = (v) => {
    if (v === "" || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const str = (v) => (v === null || v === undefined ? "" : String(v).trim());
  /* 결과가 하나면 배열이 아니라 객체 하나로 온다 */
  const asArray = (v) => (!v ? [] : Array.isArray(v) ? v : [v]);

  async function request(service, operation, params) {
    const key = (window.BUS_CONFIG && window.BUS_CONFIG.SERVICE_KEY) || "";
    if (!key || key.includes("여기에")) {
      throw new BusApiError("API 키가 없어요. js/config.js에 인증키를 넣어 주세요.", "key");
    }
    const query = new URLSearchParams({ serviceKey: key, format: "json", ...params });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res;
    let body;
    try {
      res = await fetch(`${ROOT}/${service}/${operation}?${query}`, { signal: ctrl.signal, cache: "no-store" });
      body = await res.json();
    } catch (e) {
      if (e.name === "AbortError") throw new BusApiError("응답이 늦어요. 잠시 후 다시 시도해 주세요.", "network");
      if (!res) throw new BusApiError("서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.", "network");
      throw new BusApiError(`버스 정보를 읽지 못했어요 (HTTP ${res.status}).`, res.status === 429 ? "limit" : "server");
    } finally {
      clearTimeout(timer);
    }

    /* 키·한도 오류는 공공데이터포털 게이트웨이가 다른 모양으로 보낸다 */
    const gateway = body && body.OpenAPI_ServiceResponse && body.OpenAPI_ServiceResponse.cmmMsgHeader;
    if (gateway) {
      const code = str(gateway.returnReasonCode);
      if (code === "22") throw new BusApiError("오늘 조회 가능 횟수를 모두 썼어요.", "limit");
      if (code === "20" || code === "30" || code === "31") {
        throw new BusApiError("이 인증키로는 사용할 수 없는 API예요. 공공데이터포털에서 활용 신청을 확인해 주세요.", "key");
      }
      throw new BusApiError(`버스 정보 서버 오류예요 (${gateway.returnAuthMsg || code}).`, "server");
    }
    const header = body && body.response && body.response.msgHeader;
    const code = header ? Number(header.resultCode) : -1;
    if (code === 4) return {};                       // 결과 없음은 오류가 아니라 빈 목록
    if (code !== 0) {
      throw new BusApiError(`조회하지 못했어요 (${(header && header.resultMessage) || `HTTP ${res.status}`}).`, "server");
    }
    return body.response.msgBody || {};
  }

  function routeType(code) {
    const [label, group] = ROUTE_TYPES[code] || ["기타", "etc"];
    return { code, label, group };
  }

  const parseStation = (s) => ({
    id: str(s.stationId),
    name: str(s.stationName),
    number: str(s.mobileNo),
    region: str(s.regionName),
    lat: num(s.y),
    lng: num(s.x),
    distance: num(s.distance),
  });

  const parseRoute = (r) => ({
    id: str(r.routeId),
    name: str(r.routeName),
    type: routeType(num(r.routeTypeCd)),
    destination: str(r.routeDestName),
    order: num(r.staOrder),
  });

  function parseVehicle(raw, n) {
    const min = num(raw[`predictTime${n}`]);
    const sec = num(raw[`predictTimeSec${n}`]);
    if (min === null && sec === null) return null;
    const seats = num(raw[`remainSeatCnt${n}`]);
    return {
      sec: sec !== null ? sec : min * 60,
      stopsAway: num(raw[`locationNo${n}`]),
      currentStop: str(raw[`stationNm${n}`]),
      plate: str(raw[`plateNo${n}`]),
      seats: seats !== null && seats >= 0 ? seats : null,
      crowded: CROWDED[num(raw[`crowded${n}`])] || "",
      lowFloor: num(raw[`lowPlate${n}`]) === 1,
    };
  }

  const list = async (service, operation, params, field, parse) =>
    asArray((await request(service, operation, params))[field]).map(parse);

  window.BusAPI = {
    BusApiError,

    /* 정류소 조회 */
    searchStations: (keyword) =>
      list(STATION, "getBusStationListv2", { keyword }, "busStationList", parseStation),
    stationsAround: (lat, lng) =>
      list(STATION, "getBusStationAroundListv2", { x: lng, y: lat }, "busStationAroundList", parseStation),
    stationInfo: async (stationId) => {
      const body = await request(STATION, "busStationInfov2", { stationId });
      const item = asArray(body.busStationInfo)[0];
      return item ? parseStation(item) : null;
    },
    stationRoutes: (stationId) =>
      list(STATION, "getBusStationViaRouteListv2", { stationId }, "busRouteList", parseRoute),

    /* 도착정보 조회 */
    arrivals: (stationId) =>
      list(ARRIVAL, "getBusArrivalListv2", { stationId }, "busArrivalList", (raw) => ({
        ...parseRoute(raw),
        stopped: str(raw.flag) === "STOP",
        waiting: str(raw.flag) === "WAIT",
        buses: [parseVehicle(raw, 1), parseVehicle(raw, 2)].filter(Boolean),
      })),

    /* 버스위치 조회 */
    busLocations: (routeId) =>
      list(LOCATION, "getBusLocationListv2", { routeId }, "busLocationList", (b) => ({
        plate: str(b.plateNo),
        stationId: str(b.stationId),
        seq: num(b.stationSeq),
        state: STATES[num(b.stateCd)] || "",
        seats: num(b.remainSeatCnt) >= 0 ? num(b.remainSeatCnt) : null,
        crowded: CROWDED[num(b.crowded)] || "",
        lowFloor: num(b.lowPlate) === 1,
      })),
  };
})();
