<?php
// Public metadata and previously edited draft only. Re-fetch all sources on each run.
return json_decode(<<<'CASE_DATA'
{
  "region": "글로벌",
  "field": "원자력 연료시장",
  "from": "2026-10-15",
  "to": "2026-12-13",
  "claims": [
    {
      "text": "바라카 추가 공급은 확정됐으나 실제 인도와 구분해 납품 시점 확인이 우선이다.",
      "refs": [
        "S01"
      ],
      "type": "판단",
      "priority": 0,
      "id": "C01"
    },
    {
      "text": "한전원자력연료는 바라카 원전에 핵연료 추가 6개 주기 공급을 확정했다.",
      "refs": [
        "S01"
      ],
      "type": "사실",
      "priority": 1,
      "id": "C02"
    },
    {
      "text": "기존 연료 설계·엔지니어링은 지속하며 첨단 연료 도입 가능성에 대비해 인허가를 지원할 예정이다.",
      "refs": [
        "S01"
      ],
      "type": "사실",
      "priority": 1,
      "id": "C03"
    },
    {
      "text": "enCore Energy는 Upper Spring Creek 첫 유정구역 승인 후 12월 1일 초기 추출을 시작했다.",
      "refs": [
        "S05",
        "S03"
      ],
      "type": "사실",
      "priority": 1,
      "id": "C04"
    },
    {
      "text": "초기 운영은 저유량으로 진행되며 폐기물 처리정 운영의 최종 승인을 기다리고 있다.",
      "refs": [
        "S03"
      ],
      "type": "사실",
      "priority": 1,
      "id": "C05"
    },
    {
      "text": "Centrus는 Piketon에 2033년까지 96개 농축 캐스케이드를 배치하는 방안을 목표로 제시했다.",
      "refs": [
        "S06"
      ],
      "type": "사실",
      "priority": 1,
      "id": "C06"
    },
    {
      "text": "이는 종전 추정보다 13년 앞당긴 목표로 실제 배치 실적과 구분해야 한다.",
      "refs": [
        "S06"
      ],
      "type": "변경점",
      "priority": 1,
      "id": "C07"
    },
    {
      "text": "연료실은 바라카 추가 공급의 납품 시점과 첨단 연료 인허가 지원 조건을 확인해야 한다.",
      "refs": [
        "S01"
      ],
      "type": "확인사항",
      "priority": 2,
      "id": "C08"
    },
    {
      "text": "연료실은 Upper Spring Creek의 폐기물 처리정 승인과 본격 운영 일정을 확인해야 한다.",
      "refs": [
        "S03"
      ],
      "type": "확인사항",
      "priority": 2,
      "id": "C09"
    },
    {
      "text": "연료실은 Centrus 확대 목표의 이행 조건과 세부 일정을 확인해야 한다.",
      "refs": [
        "S06"
      ],
      "type": "확인사항",
      "priority": 2,
      "id": "C10"
    }
  ],
  "events": [
    {
      "id": "E01",
      "title": "바라카 원전 추가 6개 주기 핵연료 공급 확정",
      "date": "2026-11-30",
      "status": "시점별 대조 필요",
      "refs": [
        "S01",
        "S02"
      ]
    },
    {
      "id": "E02",
      "title": "어퍼 스프링 크리크 우라늄 추출 시작",
      "date": "2026-12-03",
      "status": "제목 표현 · 착수",
      "refs": [
        "S03",
        "S04"
      ]
    },
    {
      "id": "E03",
      "title": "어퍼 스프링 크리크 최종 허가 및 추출 예정",
      "date": "2026-11-19",
      "status": "제목 표현 · 계획·예정",
      "refs": [
        "S05"
      ]
    },
    {
      "id": "E04",
      "title": "센트러스 우라늄 농축 확대 계획 가속",
      "date": "2026-12-08",
      "status": "제목 표현 · 계획·예정",
      "refs": [
        "S06"
      ]
    }
  ],
  "excluded": 2,
  "method": "newsroom",
  "topic": "기존 공개 검토본 R-7439DA9 원문 재검증",
  "sources": [
    {
      "id": "S01",
      "title": "한전원자력연료, UAE 바라카 원전 추가 6개 주기 원자력연료 공급 확정으로 장기파트너십 강화",
      "url": "https://www.knfc.co.kr/board/view?pageNum=1&rowCnt=10&no1=37&linkId=55243&menuId=MENU00473&schType=0&schText=&boardStyle=&categoryId=&continent=&country=",
      "date": "2026-11-30",
      "org": "한전원자력연료",
      "key": "바라카 원전 추가 6개 주기 핵연료 공급 확정",
      "kind": "web",
      "status": "제목 표현 · 체결·승인",
      "eventDate": "",
      "text": "한전원자력연료, UAE 바라카 원전 추가 6개 주기 원자력연료 공급 확정으로 장기파트너십 강화",
      "basis": "발표 제목"
    },
    {
      "id": "S02",
      "title": "Korea to supply more nuclear fuel for Barakah",
      "url": "https://www.world-nuclear-news.org/articles/korea-to-supply-more-nuclear-fuel-for-barakah",
      "date": "2026-12-01",
      "org": "World Nuclear News",
      "key": "바라카 원전 추가 6개 주기 핵연료 공급 확정",
      "kind": "web",
      "status": "발표일 기준",
      "eventDate": "",
      "text": "Korea to supply more nuclear fuel for Barakah",
      "basis": "발표 제목"
    },
    {
      "id": "S03",
      "title": "enCore Energy Commences Initial Uranium Extraction Operations at Upper Spring Creek",
      "url": "https://encoreuranium.com/news/encore-energy-commences-initial-uranium-extraction-operations-at-upper-spring-creek/",
      "date": "2026-12-03",
      "org": "enCore Energy",
      "key": "어퍼 스프링 크리크 우라늄 추출 시작",
      "kind": "web",
      "status": "제목 표현 · 착수",
      "eventDate": "",
      "text": "enCore Energy Commences Initial Uranium Extraction Operations at Upper Spring Creek",
      "basis": "발표 제목"
    },
    {
      "id": "S04",
      "title": "Operations begin at Texas uranium project",
      "url": "https://www.world-nuclear-news.org/articles/operations-begin-at-texas-uranium-project",
      "date": "2026-12-04",
      "org": "World Nuclear News",
      "key": "어퍼 스프링 크리크 우라늄 추출 시작",
      "kind": "web",
      "status": "제목 표현 · 착수",
      "eventDate": "",
      "text": "Operations begin at Texas uranium project",
      "basis": "발표 제목"
    },
    {
      "id": "S05",
      "title": "enCore Energy Receives Final Wellfield Authorization at Upper Spring Creek; Uranium Extraction Expected to Begin in Early December",
      "url": "https://encoreuranium.com/news/encore-energy-receives-final-wellfield-authorization-at-upper-spring-creek-uranium-extraction-expected-to-begin-in-early-december/",
      "date": "2026-11-19",
      "org": "enCore Energy",
      "key": "어퍼 스프링 크리크 최종 허가 및 추출 예정",
      "kind": "web",
      "status": "제목 표현 · 계획·예정",
      "eventDate": "",
      "text": "enCore Energy Receives Final Wellfield Authorization at Upper Spring Creek; Uranium Extraction Expected to Begin in Early December",
      "basis": "발표 제목"
    },
    {
      "id": "S06",
      "title": "Centrus accelerates enrichment expansion plans",
      "url": "https://www.world-nuclear-news.org/articles/centrus-accelerates-enrichment-expansion-plans",
      "date": "2026-12-08",
      "org": "World Nuclear News",
      "key": "센트러스 우라늄 농축 확대 계획 가속",
      "kind": "web",
      "status": "제목 표현 · 계획·예정",
      "eventDate": "",
      "text": "Centrus accelerates enrichment expansion plans",
      "basis": "발표 제목"
    }
  ]
}
CASE_DATA,true,16,JSON_THROW_ON_ERROR);
