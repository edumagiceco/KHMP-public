# 한수원 연료실 AI4PM 웹 체험판

이 묶음은 방문자용 Docker 서비스다. **기본 상태는 예시 모드**다. 사용자 PC의 ChatGPT 로그인이나 로컬 모델을 요구하지 않는다. 단일 서버에서 여러 브라우저가 각자 합성 자료로 실습한다. 아직 외부 공개 주소는 없다.

## 1. 예시 체험 시작

Docker Engine 또는 Docker Desktop과 Docker Compose v2가 필요하다. Windows는 Linux 컨테이너로 실행한다.

1. ZIP 전체를 같은 폴더에 푼다. Docker를 시작하고 macOS에서는 start-web.command, Windows에서는 start-web.cmd를 실행한다. Linux에서는 `sh start-web.command`를 실행한다. 스크립트는 현재 CPU에 맞는 이미지를 읽는다.
2. [업무 종합 현황](http://127.0.0.1:18822/) 또는 [PDF 보고서](http://127.0.0.1:18822/#report)를 연다. 이 주소는 실행 중인 PC에서만 접속할 수 있다. 외부에 보낼 주소로 사용하지 않는다.
3. 예시 보고서를 열고 표 번호와 수치를 눌러 원문을 확인한다. 문장을 수정하고 사유를 적어 승인한 뒤 한글 파일을 받는다. 구매안을 승인한 다음 정정호로 바꿔 이전 결과를 비교하고 다시 승인한다. 이전 구매안의 출력이 보류된다.
4. ‘장기 표 누락’은 비교를 보류한다. ‘직접 설정한 지수’에서 29.63과 표 85로 PDF를 만들면 31.20 대비 −1.57이 된다.

PDF 두 권을 직접 판독한 뒤 발행호별 합성 예시 문안과 결합한다. 지수와 표 위치는 바꿀 수 있다. 예시에는 이전 구독판 생성 결과를 편집한 문안과 추가 예문이 있다. 방문자가 현재 모델을 호출했다고 표시하지 않는다. 임의의 회사 PDF나 실제 계약서는 사용하지 않는다. 면담은 준비된 문안만 제공한다.

중지할 때는 이 폴더에서 `docker compose -f compose.web.yaml down`을 실행한다. 포트가 이미 사용 중이면 AI4PM_WEB_PORT 환경변수를 다른 포트로 설정한 뒤 시작한다. 소스에서 새로 빌드하려면 `docker compose -f compose.web.yaml up -d --build --wait`를 사용한다.

## 2. 방문자용 실시간 생성 설정

운영자가 별도 OpenAI API 프로젝트와 비용 범위를 정한 뒤 사용한다. 공개 배포 시 HTTPS 설정을 먼저 확인한다. API 요금은 운영자의 API 프로젝트에 귀속된다. 웹판은 개인 구독 인증으로 대체 호출하지 않는다.

- ZIP의 루트에 .secrets 폴더를 만든다. 프로젝트 API 키는 .secrets/openai_key 파일에, 방문자용 임의의 긴 영문·숫자 암호는 .secrets/visitor_password 파일에 각 한 줄로 저장한다. 방문 암호는 16자 이상이어야 한다. 방문자에게는 로그인 이름 demo와 방문 암호만 별도로 전달한다. 키 파일, 인증 정보, .env는 배포 파일로 다시 압축하지 않는다.
- 파일은 Docker가 실행하는 UID 10001에서 읽혀야 한다. Linux에서는 전용 소유자 또는 그룹에 읽기 권한을 주고 일반 사용자의 접근을 제한한다. 다른 위치라면 AI4PM_KEY_FILE과 AI4PM_PASSWORD_FILE로 파일 절대 경로를 지정한다.
- 기본 모델은 gpt-4.1-mini다. 다른 모델을 쓸 경우 구조화 출력 및 해당 프로젝트의 접근 권한을 먼저 점검한다. 예시는 docker/web/.env.sample에 있다. [모델 사양](https://developers.openai.com/api/docs/models/gpt-4.1-mini)과 [구조화 출력](https://developers.openai.com/api/docs/guides/structured-outputs)을 참고한다.
- 먼저 기본판에서 이미지를 불러온다. ZIP의 AMD64 이미지를 쓰는 경우 후속 명령에서도 AI4PM_WEB_IMAGE를 khmp-ai4pm-web:20261212-amd64로 지정한다. ARM64에서는 기본값을 사용한다.

```sh
docker compose -f compose.web.yaml -f compose.web.api.yaml up -d --no-build --pull never --wait
```

실시간 모드에는 브라우저 인증이 나타난다. 생성 버튼을 누르면 합성 정보지에서 읽은 문단과 표 및 고정 지시만 서버가 OpenAI로 보낸다. 사용자가 편집한 본문, 확인 사유, 접속 암호 및 구매안은 전송하지 않는다. API 실패 시 이유를 표시하고 작성을 보류한다. API 모드는 모의 응답으로 검증했다. 별도 과금 키를 이용한 실호출 검증은 남아 있다.

기본 상한은 UTC 하루 기준 브라우저 세션당 3회 실행, 전체 서버 30회 API 요청이다. 실행 한 번에 정상 2회, 보완 포함 최대 3회 요청한다. 요청당 출력 상한은 1,800토큰이다. 실패한 요청도 집계되며 잔여 한도가 부족하면 실행 중에도 중단될 수 있다. 동시 생성은 1건이다. 세션 초기화나 브라우저 교체로 방문자별 제한이 달라질 수 있다. 전역 요청 상한은 Docker usage 볼륨에 저장한다. 요청 횟수는 금액 상한이 아니다. API 프로젝트 사용량과 예산 알림을 별도로 점검한다.

## 3. 추후 HTTPS 주소 연결

도메인과 인증서는 별도다. 단일 서버의 HTTPS 리버스 프록시에서 내부 127.0.0.1:18822로 전달하고 원래 Host, Origin, Authorization, 쿠키를 유지한다. 경로 접두어 없이 전용 도메인의 루트에서 서비스한다. POST 본문은 최대 6,010,000바이트이며 프록시 캐시를 끈다. 서버에 도메인을 등록한 후 예를 들어 아래 설정으로 기동한다. 아래 도메인은 예시다.

```sh
export AI4PM_WEB_ORIGIN=https://demo.example.org
# 예시 모드 + 접속 암호
docker compose -f compose.web.yaml -f compose.web.https.yaml up -d --no-build --pull never --wait
# 또는 유료 모드 + 접속 암호
docker compose -f compose.web.yaml -f compose.web.api.yaml up -d --no-build --pull never --wait
```

외부에 링크를 전달하기 전 별도 브라우저에서 로그인, /health의 reportMode, PDF 생성, 승인, HWPX 다운로드를 확인한다. HTTPS 접속 또는 API 모드에서는 방문 암호가 없으면 기동이 중단된다. 외부 프록시에 요청 빈도 제한을 설정한다. 운영 서비스의 사내 사용자 인증과 결재는 포함하지 않는다.

원문과 상세 보고서는 브라우저별로 메모리에 분리하고 유휴 30분, 초기화 또는 서비스 재시작 시 삭제한다. 승인 요약, 실습 이력 및 구매 데이터는 브라우저에 남는다. 공용 PC에서는 별도 브라우저 프로필을 사용하고 실습 종료 후 초기화한다. 한 브라우저 여러 탭 동시 편집은 피한다.

## 4. 무결성과 복구

ZIP 루트에서 `shasum -a 256 -c SHA256SUMS.txt` 또는 `sha256sum -c SHA256SUMS.txt`로 확인한다. 두 CPU용 이미지를 포함한다. 서버 설정을 바꾸기 전에 필요한 문서를 내려받는다. 예시판으로 복귀할 때는 프록시를 분리하고 AI4PM_WEB_ORIGIN을 해제한 뒤 시작 스크립트를 실행한다. 사용량 기록을 유지하려면 볼륨을 삭제하지 않는다.
