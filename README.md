# KHMP · AI4PM

연료시장 공개 정보와 합성 사례를 이용해 원문 대조, 보고서 작성, 검토 이력과 비용 관리를 시연하는 웹 프로젝트입니다. 업무 검토용 데모이며 실제 승인과 발송은 수행하지 않습니다.

## 실행하기

### Python 웹 체험판

저장소 루트에서 Docker Compose로 실행합니다. 예시 모드는 외부 AI 서비스 키 없이 사용할 수 있습니다.

```sh
docker compose -f compose.web.yaml up -d --build --wait
```

[브라우저에서 열기](http://127.0.0.1:18822/) · [웹 실행 안내](docker/web/WEB.md) · [독립 데모 안내](fuel-demo/README.md)

### PHP·MySQL 시장조사 데모

`dothome/`에는 PHP 8.4와 MySQL 8 기반의 시장조사, PDF·OCR, 근거 검증, 보고서 및 실증함 코드가 있습니다. 기본 조사, 심층 조사, 기존 공개 사례 재검증을 지원합니다. 실시간 AI 요청에는 설치자가 등록한 API 키가 사용되며 비용이 발생합니다.

```sh
python3 scripts/package_dothome.py /tmp/ai4pm-demo.zip
```

[설치 안내](dothome/install/INSTALL.txt)에 따라 설치합니다. 예시 도메인과 계정은 자신의 환경에 맞게 바꿉니다. DB 자격증명과 방문자 암호, API 키는 Git 외부에서 관리하고 웹 루트 밖에 `ai4pm-private.php`를 설정하세요. 외부에 서비스할 때는 HTTPS와 방문자 인증을 적용하세요.

비용 관리자와 실증 참여자 접속은 기본적으로 비활성화되어 있습니다. 필요한 경우 서버의 `lib/` 아래에 아래 파일을 별도로 설정하세요. 배포 ZIP에는 이 파일들이 포함되지 않습니다.

- `cost-access.local.php`는 새 관리자 키의 SHA-256 해시 문자열을 반환합니다.
- `field_ids.local.php`는 각 개인키의 SHA-256 해시를 키로, 참여자 ID를 값으로 갖는 PHP 배열을 반환합니다. 작성자는 PW01, 검토자는 PR01 같은 ID를 사용합니다.

키는 각각 독립적인 임의 값으로 생성하고 원문과 해시 모두 커밋하지 마세요.

### 연구 모듈과 정적 화면

- `pilot/`, `tests/`, `scripts/`에 분석 파이프라인과 합성 시험, 패키징 코드를 담았습니다. 전체 연구 환경이 사용하는 비공개 원본 문서와 데이터 목록은 제외했습니다. 루트 `compose.yaml`의 내부 자료 자동 수집은 꺼져 있습니다.
- `sites/khmp-field-v2/dist/`는 정적 화면의 소스입니다. 별도 배포에 쓰는 Pyodide 실행 환경과 생성된 엔진 ZIP은 포함하지 않습니다.
- `dothome/assets/vendor/`에 포함한 브라우저 구성요소는 [각 라이선스와 고지](dothome/assets/vendor/NOTICE.txt)를 참고하세요.

## 공개 범위와 검사

운영 자격증명, 실제 계정 정보, 개인 실증키, 비용 관리자 키, 구독 원문, 업무 기록, 백업 및 원본 저장소 이력은 제외한 소스 스냅샷입니다. 실습에는 합성 자료를 사용하세요.

```sh
python3 -m pip install -e .
python3 -m unittest discover -s tests
php dothome/tests/bulletins.php
```

비공개 데이터가 필요한 시험과 일부 환경 의존 시험은 생략될 수 있습니다. 현재 `dothome/tests/briefing_export.php`의 고정 쪽수 검사와 `dothome/tests/office.php`의 분기 엑셀 반환 형식 검사는 현행 출력과 맞지 않아 실패합니다.

