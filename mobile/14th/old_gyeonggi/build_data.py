"""경기데이터드림에서 브라우저로 저장한 4개 파일을 읽어 data.js로 정리한다.

브라우저 '다른 이름으로 저장'은 JSON을 HTML로 감싸고, 인증키가 든 주소를
주석으로 남긴다. 여기서 JSON 본문만 꺼내고 필요한 항목만 남겨서
인증키가 data.js에 들어가지 않게 한다.

사용법: python build_data.py
"""
import html
import json
import re
from pathlib import Path

HERE = Path(__file__).parent


def load_rows(filename):
    text = (HERE / filename).read_text(encoding="utf-8")
    body = re.search(r"<body>(.*)</body>", text, re.S)
    raw = html.unescape(body.group(1) if body else text)
    data = json.loads(raw)
    service = next(iter(data))
    head, rows = data[service][0]["head"], data[service][1]["row"]
    code = head[1]["RESULT"]["CODE"]
    if code != "INFO-000":
        raise SystemExit(f"{filename}: API 오류 {code}")
    total = head[0]["list_total_count"]
    if total > len(rows):
        print(f"주의: {filename}은 {total}건 중 {len(rows)}건만 저장됨 (pIndex=2로 더 받아야 함)")
    return rows


def sigun_from_addr(addr):
    # "경기도 수원시 팔달구 ..." → "수원시"
    parts = (addr or "").split()
    return parts[1] if len(parts) > 1 else ""


def fmt_date(d):
    return f"{d[:4]}.{d[4:6]}.{d[6:8]}" if d and len(d) == 8 else ""


def coords(r):
    lat, lng = r.get("REFINE_WGS84_LAT"), r.get("REFINE_WGS84_LOGT")
    return [round(lat, 6), round(lng, 6)] if lat and lng else None


def lodging(rows, kind):
    out = []
    for r in rows:
        if r["BSN_STATE_NM"] != "영업중":
            continue  # 폐업·휴업·취소 업체는 안내에서 뺀다
        addr = r.get("REFINE_ROADNM_ADDR") or r.get("REFINE_LOTNO_ADDR") or ""
        out.append({
            "kind": kind,
            "name": r["BIZPLC_NM"].strip(),
            "sigun": sigun_from_addr(r.get("REFINE_LOTNO_ADDR") or addr),
            "addr": addr,
            "tel": r.get("LOCPLC_FACLT_TELNO") or "",
            "rooms": r.get("ROOM_CNT"),
            "floors": r.get("TOT_FLOOR_CNT"),
            "since": fmt_date(r.get("LICENSG_DE")),
            "pos": coords(r),
        })
    return out


def resorts(rows):
    return [{
        "kind": "resort",
        "name": r["TOURESRT_NM"].strip(),
        "type": r["TOURESRT_DIV_NM"],
        "sigun": r["SIGUN_NM"],
        "addr": r.get("REFINE_ROADNM_ADDR") or r.get("REFINE_LOTNO_ADDR") or "",
        "area": r.get("APPONT_AR"),
        "since": fmt_date(r.get("APPONT_DE")),
        "operator": r.get("OPERT_MAINBD_NM") or "",
        "pos": coords(r),
    } for r in rows]


def citytours(rows):
    return [{
        "kind": "tour",
        "name": r["CITYTOUR_COURSE_NM"].strip(),
        "sigun": r["SIGUN_NM"],
        "days": r.get("CITYTOUR_OPERATE_DE_INFO") or "",
        "tel": r.get("CONTCT_NO") or "",
        "url": r.get("HMPG_ADDR") or "",
        "board": r.get("CITYTOUR_BRDNG_PLC") or "",
        "fee": r.get("USE_CHRG") or "",
        "course": r.get("OPERATE_COURSE_INFO") or "",
        "pos": None,
    } for r in rows]


def main():
    items = (
        resorts(load_rows("resort.json"))
        + lodging(load_rows("staying.json"), "stay")
        + lodging(load_rows("pension.json"), "pension")
        + citytours(load_rows("citytour.json"))
    )
    js = "window.TOUR_DATA = " + json.dumps(items, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (HERE / "data.js").write_text(js, encoding="utf-8")
    counts = {}
    for it in items:
        counts[it["kind"]] = counts.get(it["kind"], 0) + 1
    print("data.js 생성:", counts)


if __name__ == "__main__":
    main()
