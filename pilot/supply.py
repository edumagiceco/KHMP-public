"""Synthetic partner directory. Coordinates illustrate regions only."""

from datetime import date, timedelta
from .store import PilotError, valid_date

AS_OF = "2026-12-06"
# Korean name, international name, alias, region, country and two illustrative markers.
DIRECTORY = [
    ("노스라인", "Northline Demo", "NLD", "북미", "캐나다", (-116, 54), (-83, 48)),
    ("웨스트포트", "Westport Office", "WPO", "북미", "미국", (-114, 38), (-86, 34)),
    ("솔라리스", "Solaris Norte", "SOL", "남미", "브라질", (-54, -12), (-46, -22)),
    ("안데스", "Andes Pacific", "APC", "남미", "칠레", (-70, -28), (-72, -41)),
    ("노르딕", "Nordic Bridge", "NBR", "유럽", "스웨덴", (16, 62), (14, 56)),
    ("블루헤이븐", "Bluehaven Europe", "BHV", "유럽", "프랑스", (-1, 46), (5, 49)),
    ("아틀라스", "Atlas South", "ATS", "아프리카", "남아프리카공화국", (20, -32), (29, -27)),
    ("사바나", "Savanna Hub", "SVH", "아프리카", "케냐", (36, 2), (40, -3)),
    ("오리온", "Orion Central", "ORC", "아시아", "카자흐스탄", (57, 49), (77, 45)),
    ("사쿠라", "Sakura Link", "SKL", "아시아", "일본", (136, 35), (142, 43)),
    ("서던크로스", "Southern Cross", "SCX", "오세아니아", "호주", (120, -25), (147, -31)),
    ("블루헤이븐", "Bluehaven Pacific", "BHV", "오세아니아", "뉴질랜드", (172, -42), None),
]
TOPICS = [
    (
        "일정 정정",
        "설명회 날짜 정정 공지가 도착했습니다.",
        "기존 초청장과 새 공지의 날짜가 다릅니다. 변경된 일정표를 요청했습니다.",
        "최종 일정표를 언제 받을 수 있습니까?",
        "When can we receive the revised schedule?",
    ),
    (
        "답변 대기",
        "품질 증빙의 갱신본을 요청했습니다.",
        "기존 증빙의 발급일만 확인됐습니다. 갱신본 제출일은 회신 대기 중입니다.",
        "갱신본의 발급 예정일을 확인해 주시겠습니까?",
        "Could you confirm when the renewed certificate will be issued?",
    ),
    (
        "문서 확인",
        "제출 서식 개정 안내가 등록됐습니다.",
        "기존 양식의 서명란이 변경됐습니다. 적용되는 문서 범위는 확인이 필요합니다.",
        "새 서식의 적용 범위는 어디까지입니까?",
        "Which documents require the new form?",
    ),
    (
        "담당 변경",
        "계약 문의 창구가 변경됐습니다.",
        "안내문에 새 담당 부서가 기재됐습니다. 진행 중인 문의의 인계 여부를 확인해야 합니다.",
        "미결 문의도 새 담당 부서로 인계됐습니까?",
        "Have the outstanding inquiries been handed over?",
    ),
    (
        "자료 접수",
        "분기 자료의 번역본이 접수됐습니다.",
        "원문과 번역본의 판본 날짜가 다릅니다. 동일한 기준인지 검토가 필요합니다.",
        "원문과 번역본의 기준일이 같습니까?",
        "Do both versions share the same reference date?",
    ),
    (
        "상충",
        "두 공지의 회신 기한이 다릅니다.",
        "공지 A는 월말, 공지 B는 다음 달 초로 안내합니다. 어느 쪽도 확정 처리하지 않았습니다.",
        "어느 공지의 기한을 적용해야 합니까?",
        "Which notice sets the applicable deadline?",
    ),
]
STAGES = ("원료", "가공", "품질", "물류")

# Separate IDs preserve the meaning of articles already saved in a briefing.
UPDATES = [
    (
        "서류 발급일이 12월 9일에서 12일로 변경",
        "출하 서류 발급이 3일 늦어집니다.",
        "계약상 납기 변경 여부는 회신 대기 중입니다.",
        "서류 발급이 늦어져도 기존 납기일을 지킬 수 있습니까?",
        "Can you meet the agreed delivery date despite the paperwork delay?",
    ),
    (
        "검사 성적서 양식 개정",
        "신규 서식에 발행 기관 확인란이 추가됐습니다.",
        "기접수 문서에 새 서식이 필요한지 확인해야 합니다.",
        "이미 제출한 성적서도 새 양식으로 다시 내야 합니까?",
        "Must previously submitted certificates be reissued?",
    ),
    (
        "인도 확인서의 수신 부서 변경",
        "새 확인 창구가 공지됐습니다.",
        "이전 창구에 접수된 건의 인계 여부가 남았습니다.",
        "기접수 건의 인계 내역을 받을 수 있습니까?",
        "Can you confirm the handover of existing requests?",
    ),
    (
        "분기별 공급 확인서 발행 보류",
        "최종 서명 전 사본만 접수했습니다.",
        "확정본 수령일이 필요합니다.",
        "서명본은 언제 제공됩니까?",
        "When can you provide the signed copy?",
    ),
    (
        "연말 업무 휴무 공지",
        "서류 접수 마감이 앞당겨졌습니다.",
        "기존 접수분 처리 기한은 공지에 없습니다.",
        "휴무 전에 접수한 서류의 처리일을 알려주시겠습니까?",
        "When will pending documents be processed?",
    ),
    (
        "포장 명세서의 단위 표기 정정",
        "공급사가 수정된 문서 번호를 발행했습니다.",
        "정정 범위와 기존 문서의 유효성을 확인해야 합니다.",
        "어느 판본을 최종 검토에 사용해야 합니까?",
        "Which packing list revision should we use?",
    ),
    (
        "원산지 확인 자료 추가 요청",
        "검토 목록에 증빙 한 항목이 추가됐습니다.",
        "제출 대상 계약 범위가 미확인입니다.",
        "추가 증빙이 필요한 계약 범위를 알려주시겠습니까?",
        "Which contracts require additional evidence?",
    ),
    (
        "정기 보고서의 집계 기간 불일치",
        "표지와 본문의 기준 기간이 다릅니다.",
        "수정 자료 발행 전 수치 사용을 보류합니다.",
        "어떤 기간을 기준으로 집계했습니까?",
        "Which period do the figures cover?",
    ),
    (
        "인수 확인 절차 변경",
        "인수 확인에 서명본이 필요하다고 안내됐습니다.",
        "전자 서명을 인정하는지 미확인입니다.",
        "전자 서명도 인정됩니까?",
        "Are digital signatures accepted?",
    ),
    (
        "품질 인증 갱신 심사 중",
        "갱신 신청이 접수됐습니다.",
        "새 인증서 발급 시점은 미확정입니다.",
        "갱신 결과를 언제 공유할 수 있습니까?",
        "When can you share the renewal decision?",
    ),
    (
        "연말 납품 확인표 수정",
        "담당자가 변경된 양식을 보냈습니다.",
        "확정된 일정과 임시 일정을 구별해야 합니다.",
        "이번 수정으로 확정된 기한이 바뀌었습니까?",
        "Does this revision affect any confirmed dates?",
    ),
    (
        "공급 확인 공지 두 건의 내용 상충",
        "회신 기한을 다르게 안내한 공지가 두 건 있습니다.",
        "최종 공지 판본이 필요합니다.",
        "어느 공지의 회신 기한이 유효합니까?",
        "Which notice gives the correct reply deadline?",
    ),
]


def directory(as_of=AS_OF):
    if not "2000-01-01" <= valid_date(as_of) <= AS_OF:
        raise PilotError("자료 기준일은 2000년부터 2026년 12월 6일까지입니다.")
    partners = []
    sites = []
    issues = []
    for i, (name, en, alias, region, country, a, b) in enumerate(DIRECTORY):
        pid = f"P{i + 1:02}"
        partners.append(dict(id=pid, name=name, en=en, alias=alias, region=region, country=country))
        for j, point in enumerate((a, b)):
            idx = i * 2 + j
            sid = f"S{idx + 1:02}"
            sites.append(
                dict(
                    id=sid,
                    partners=[pid, "P02"] if idx == 1 else [pid],
                    name=f"{name} {country} {['서부', '동부'][j]}센터",
                    country=country,
                    point=point,
                    stage=STAGES[idx % 4],
                )
            )
            if not point:
                continue
            if not j and as_of >= AS_OF:
                headline, fact, unknown, question, english = UPDATES[i]
                issues.append(
                    dict(
                        id=f"{sid}-R1",
                        site=sid,
                        category="공급 확인",
                        title=headline,
                        detail=fact,
                        unknown=unknown,
                        ko=question,
                        en=english,
                        date="2026-12-06",
                        available=AS_OF,
                        event="2026-12-05",
                        sources=[f"{name} 합성 회신 {sid}-R1 · 1쪽"],
                        prior="12월 2일 최초 공지 · 발급 예정일 12월 9일" if i == 0 else "",
                    )
                )
            for k in range(3):
                typ, title, detail, ko, eng = TOPICS[(idx + k * 2) % len(TOPICS)]
                published = date(2026, 12, 5) - timedelta(days=idx % 9 + 10 * k)
                available = published + timedelta(days=1)
                if idx == 2 and k == 0:
                    available = date(2026, 12, 10)
                if str(available) > as_of:
                    continue
                eid = f"{sid}-{k + 1}"
                origins = [f"합성 공지 {eid} · 1쪽"]
                if typ == "상충" or k == 2:
                    origins.append(f"교차 확인 자료 {eid} · 2쪽")
                if idx == 5 and k == 1:
                    origins = []
                event = dict(
                    id=eid,
                    site=sid,
                    category=typ,
                    title=title,
                    detail=detail,
                    ko=ko,
                    en=eng,
                    date=str(published),
                    available=str(available),
                    event=str(published - timedelta(days=2)),
                    sources=origins,
                )
                if typ == "일정 정정":
                    event["prior"] = f"{published - timedelta(days=4)} · 최초 공지에서는 변경 전 일정으로 안내했습니다."
                issues.append(event)
    issues.sort(key=lambda e: e["date"], reverse=True)
    return dict(partners=partners, sites=sites, issues=issues, as_of=as_of)


def validate_brief(data):
    from .mvp import text

    source = directory(text(data, "as_of", 10))
    pid = text(data, "partner", 10)
    sites = {s["id"] for s in source["sites"] if pid in s["partners"]}
    ids = data.get("issues")
    if not sites or not isinstance(ids, list) or not 1 <= len(ids) <= 3 or not all(isinstance(x, str) for x in ids):
        raise PilotError("면담할 회사와 근거를 1~3개 선택하세요.")
    chosen = [e for e in source["issues"] if e["id"] in ids and e["site"] in sites and e["sources"]]
    if len(chosen) != len(ids):
        raise PilotError("선택한 회사의 유효한 원문을 다시 확인하세요.")
    return dict(
        partner=pid,
        as_of=source['as_of'],
        issues=ids,
        articles=chosen,
        question=text(data, 'question', 600),
        english=text(data, 'english', 600, False),
        memo=text(data, 'memo', 1000, False),
        owner=text(data, 'owner', 50),
        due=valid_date(text(data, 'due', 10)),
        done=data.get('done') is True,
    )
