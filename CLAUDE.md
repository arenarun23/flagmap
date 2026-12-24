# 세계 국기 친구들 (flagmap)

세계 나라의 국기·이름·설명을 보고 음성으로 듣는 놀이. 첫 화면에 3D 지구본(canvas)이 20초에 한 바퀴 돈다.

## 구조
- `index.html` 하나(약 145KB)에 데이터·스타일·스크립트가 모두 있다. `manifest.webmanifest` 는 **가로 고정**(`orientation:landscape`) → 가로 화면 기준으로 확인한다.
- `culture.js`: 나라별 전통 문화·음식·옷 `CULT[코드]=[[이모지,설명]×3]`(설명 칸의 문화/음식/옷 탭). `globe3d.js`: 🌍 버튼으로 여는 전체 화면 3D 지구본(끌어서 돌리기·확대·나라 누르기·찾기·이름/격자 켜고 끄기). `cities.js`: 지구본의 수도·주요 도시·섬·산 `CITY[코드]=[[이름,위도,경도,종류,이모지,설명],…]`(종류 0 도시·1 수도·2 섬·3 산. ⭐수도·흰 점 도시·초록 점 섬·주황 세모 산, 누르면 설명 카드. 섬·산은 지금 한국·북한만). 위에 적힌 순서가 화면에 먼저 보이는 순서다. 모두 정적 파일, 외부 호출 없음.
- `earth/`: 지구본 바탕. `earth-8k.webp`(8192×4096, NASA Blue Marble + NOAA ETOPO 높이 음영)·`earth-2k.webp`(먼저 보이는 작은 것)·`borders.json`(Natural Earth 1:50m, 201개 나라 모양)·`height-4k.webp`(땅 높이)·출처 `LICENSE-earth.txt`. 카메라는 원근(`view()`), 기울이기는 `tilt`(⛰️ 단추·두 손가락 위아래·마우스 오른쪽 끌기). 셰이더와 JS(`put`/`unproject`)가 같은 계산을 하므로 한쪽을 고치면 다른 쪽도 고친다. 산 높이는 `RELIEF` 로 부풀린 값이다. 위성사진은 WebGL2 로 그리고, 안 되는 기기는 색칠 지도로 바뀐다. 기기 메모리에 따라 사진 크기를 4096/6144/8192 로 줄여 올린다.
- 나라 데이터: `const C = [ ['kr','대한민국','South Korea',['한국','남한','코리아'],'아이 눈높이 설명'], … ]` (코드, 한국어 이름, 영어 이름, 음성 별칭 배열, 설명). 나라를 추가하면 같은 형식으로 넣는다.
- 국기 이미지는 `https://flagcdn.com`(`flagURL`), 글꼴은 Google Fonts — 외부 의존.
- 음성 합성 `speechSynthesis`, 선택한 음성은 `localStorage('voice_<언어>')`. 알아듣지 못했거나 없는 나라는 안내 음성을 낸다.

## 공통 규칙 (AIEDU 허브)
- 이 앱은 **AIEDU 허브**(https://aiedu-pearl.vercel.app)의 서비스 중 하나다. 허브는 `arenarun23/aiedu` 저장소이고, 빌드 때 이 저장소를 가져와 `/flagmap/` 하위 경로로 서비스한다. 허브 전체 구조·점검법은 그 저장소의 `.claude/skills/aiedu-hub`, 서비스별 설명은 `.claude/skills/aiedu-services` 에 있다(필요하면 `arenarun23/aiedu` 를 add_repo 로 붙여 읽는다).
- **정적 파일 + 상대경로만** 사용한다(`/foo.js` 같은 절대경로 금지). 서버·API 키 없음. 빌드가 필요한 구조로 바꾸지 않는다.
- **화면이 깨지지 않고 한 화면에 맞는 것**이 중요하다(주 사용 기기: 삼성 태블릿 가로·폰). 수정 후 1280×560, 1366×650, 800×1280, 390×780, 360×640, 800×360 크기에서 확인한다(허브 저장소 `scripts/fit-check.mjs` 참고). 아이용 큰 터치 버튼은 낮은 화면 미디어쿼리 안에서만 줄인다.
- `main` 에 push 하면 `.github/workflows/notify-hub.yml` 이 허브를 즉시 다시 배포한다(저장소 Secret `HUB_DEPLOY_HOOK` 사용, 20~60초). **Secret 값·훅 주소는 파일/커밋/로그에 쓰지 않는다.**
- push 전 `git fetch origin main` 으로 확인하고, 같은 앱을 다른 세션이 고치고 있었다면 rebase 해서 양쪽 기능을 모두 살린다.
- 반영이 안 보이면 코드보다 먼저 배포본을 비교한다: `curl -s https://aiedu-pearl.vercel.app/apps.json` 의 `flagmap` 항목 `sha` 가 이 저장소 최신 커밋과 같은지.
- **AIEDU 복귀 아이콘**(`a.aiedu-home`, 웃는 별 44px): 모든 서비스가 같은 모양·같은 자리(페이지 왼쪽 위 8px, `<body>` 첫 요소, 링크 `../`)에 둔다. 지우거나 옮기지 않는다. 레이아웃을 바꿀 때 왼쪽 위 52×52px 를 비워 둔다 — 이 앱의 자리 확보: 플래그 패널 왼쪽 위(상태 말풍선이 가운데라 비어 있음). 원본 코드: 허브 저장소 `templates/aiedu-home.html`.

- **외부 호스트 호출 금지(보안, CSP 가 브라우저에서 차단)**: 허용되는 외부 주소는 필기 인식 `inputtools.google.com` 하나뿐이다. 글꼴은 허브의 자체 호스팅 CSS 를 쓴다 — `<link rel="stylesheet" href="../fonts/jua.css">`(`jua`·`gowun-dodum`·`noto-sans-kr`·`noto-serif-kr`·`noto-serif-tc`). **Google Fonts 링크, CDN 이미지·스크립트를 넣지 않는다.** 이미지·데이터는 이 저장소 안에 둔다. 사용자·인식 결과를 HTML 에 넣을 땐 `esc()`/`textContent`, 속성은 큰따옴표. 자세한 규칙: 허브 저장소 `.claude/skills/aiedu-hub/references/security.md`.

- **이용 기록(익명)**: `<head>` 에 `<script src="../aiedu-log.js"></script>` 를 유지한다. 시작·완료·사용 지점에서 `window.aieduLog && aieduLog("start"|"finish"|"use", "영문소문자태그")` 만 호출하고, **아이가 입력한 낱말·필기·음성·정답·나라 이름 등 내용은 절대 넘기지 않는다**(IP·내용 미기록 원칙). 상세: 허브 저장소 `.claude/skills/aiedu-hub/references/usage-log.md`.
