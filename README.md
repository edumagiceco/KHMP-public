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

### 분기 가격전망과 조사 복구

설치 후 **분기 가격전망** 메뉴(`#forecast`)에서 정광·변환·농축의 합성 자료를 비교합니다. 방문자 세션에서 시작해 검토 의견과 모의 관측값을 기록하고 한글 검토본·증빙 ZIP을 저장할 수 있습니다. 실증키를 설정한 경우 같은 실증 그룹의 검토자와 공유하며 사례는 생성 후 30일간 조회됩니다.

- 기준일 뒤에 공개된 자료나 비교 조건이 다른 표는 산출에서 제외합니다. 외부 전망, 도구의 제안, 담당자 수정값, 나중에 확정한 관측값을 구분합니다.
- **선행 실증**의 방향 일치율은 과거 담당자의 판단을 재현한 비율입니다. 미래 가격 적중 여부는 별도 모의 사후평가에서 확인합니다. **병행 시험**에서는 합성 사본 24개를 채점할 수 있습니다.
- **시장동향 조사**에서는 연결이 끊겼을 때 저장된 단계를 확인해 재개합니다. 검증 보류 시에는 허용되는 항목에 한해 미승인 경고본을 별도로 제공합니다. 비용 관리 화면은 응답이 없는 요청을 구분합니다.

### 시장정보 통합 분석과 분기 인계

PHP 데모 홈에서 **시장정보 통합 분석**을 선택하세요. 지표와 기준월을 고르고 뉴스·사건에서 근거를 선택한 뒤 작성·인계에서 예시 초안을 만들 수 있습니다. 검토를 완료하면 한글, Excel, 검색 가능한 PDF, 증빙 ZIP을 내려받을 수 있습니다. 실시간 분석은 별도 설정과 동의가 필요하며 작성과 검증에 각각 비용이 발생합니다.

- 분석 화면은 [team1.js](dothome/assets/team1.js), 판본과 통계는 [practice.js](dothome/assets/practice.js), 보고서와 검토는 [team1.php](dothome/lib/team1.php)에서 시작합니다.
- 두 합성 데이터 파일이 포함되어 PHP 데모 실행에 Python 재처리가 필요하지 않습니다. 분석값은 교육용입니다. 실제 시장 예측이나 거래 판단에 사용하지 마세요.
- [합성본 변환](scripts/team1_market.py)과 [통계 추출](scripts/team1_extend.py)은 별도의 1조 합성 원본 프로젝트와 해당 Python 의존성이 있을 때만 실행할 수 있습니다. 원본 프로젝트와 구독 자료는 공개 저장소에서 제외했습니다.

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
php dothome/tests/forecast.php
php dothome/tests/flow.php
php dothome/tests/market.php
```

비공개 데이터가 필요한 시험과 일부 환경 의존 시험은 생략될 수 있습니다. 현재 `dothome/tests/briefing_export.php`의 고정 쪽수 검사와 `dothome/tests/office.php`의 분기 엑셀 반환 형식 검사는 현행 출력과 맞지 않아 실패합니다.


## FuelOffice 1.5.0 · Windows x64

Windows 소스는 [windows](windows), 합성 검토 인계 화면과 서버는 [dothome](dothome)에 있습니다. 실행 시 외부 LLM이나 인터넷 연결이 필요하지 않습니다. 5조의 주기계획 변경 이력, 원본 대조, 미결 처리, 암호화 인계 및 종결 증빙을 다룹니다. 검토 종결은 기술적 승인과 구분합니다.

### 로컬 빌드

저장소에는 제출 원본, 원문을 내장한 생성 파일, 개인 업무 자료와 실행 바이너리가 없습니다. 5조 기능을 포함한 빌드에는 사용 권한이 있는 5조 공개판 v1.0 ZIP과 Electron 43.8.10 Windows x64 공식 배포 ZIP이 필요합니다. 두 파일은 저장소 외부에서 준비합니다. 일반 웹 패키지는 아래의 첫 번째 Python 명령을 생략하면 주기계획 모듈 없이 생성됩니다.

Python 3, python-pptx, PHP CLI를 준비하고 저장소 루트에서 실행합니다. 출력 ZIP이 이미 있으면 기존 파일을 보관한 후 다른 폴더로 옮겨 주세요.

~~~sh
mkdir -p delivery
python3 windows/team5/prepare.py "/path/to/team5-public-v1.0.zip"
python3 scripts/package_dothome.py delivery/web.zip
python3 windows/package.py "/path/to/electron-v43.8.10-win32-x64.zip" delivery/FuelOffice-1.5.0-win-x64.zip
~~~

준비 과정에서 5조 HTML과 샘플을 로컬에 생성합니다. 생성된 웹 패키지와 Windows 배포본에도 해당 자료가 포함되므로 원본의 공유 범위를 확인하세요. 실제 운영 설정과 인증 파일은 공개 저장소의 예제와 별도로 관리하세요.

### 자체 시험

Windows에서 새 폴더에 압축을 모두 풀고 FuelOffice.exe를 실행합니다. SelfTest.cmd는 임시 프로필에서 700개 항목을 검증하며 FuelOffice-test.json에 기록합니다. [사용 안내](windows/README.txt)에서 백업, 판본 관리와 인계 순서를 확인할 수 있습니다. 합성 자료의 검증 결과는 현장 정확도나 매크로 호환성을 보장하지 않습니다. 일반 DB와 일반 내보내기는 평문이며 .foenc만 암호화됩니다.
