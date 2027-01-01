# 한수 · 정통 바둑 — 무료 웹(PWA)

> **Play Store 패키지 안내**: 이 문서는 원래의 웹(PWA) 버전 설명입니다. 이 `web/` 폴더는 Google Play용 Capacitor 패키지의 자산 폴더로도 쓰이며, 웹 버전과 달리 `play-billing.js`(PlayBillingAdapter · AdMobAdapter · 설정/상점 모달)와 법적 고지 페이지(`privacy.html` · `terms.html` · `support.html`)가 함께 들어 있습니다.
> 스토어 상품은 현재 **"실제 결제 연동 전 · 체험 모드"** 로만 동작하며(실제 요금 청구 없음), 빌드·등록 방법은 상위 폴더의 `README-BUILD.md` · `store-listing-ko.md` 를 보세요. `_headers` 는 웹 호스팅(Netlify) 전용 파일입니다.
> 아래 설명 중 '광고 없음 · 실제 결제 없음' 은 웹 버전 기준이며, Play 빌드에는 선택형 인앱 상품과(도입 시) 광고가 있습니다.

**웹(PWA) 버전은 별도 정적 호스팅에서 공개 운영 중입니다.** (Play 스토어 패키지에는 도메인 주소를 넣지 않습니다.)

따뜻한 느티나무 바둑판 위에서 9줄·13줄·19줄 정통 바둑을 즐기는 단일 페이지 웹앱(PWA)입니다.
한 개의 `index.html`에 규칙 엔진·AI·사활·계가·상점·효과음이 모두 들어 있고, 외부 네트워크 의존성이 0입니다.

## 기능

- **대국** — 9줄(스피드) · 13줄(중급) · 19줄(정통) 바둑판, AI 대국(5단계 난이도) / 2인 맞대국, 흑 · 백 · 돌가리기(무작위), 접바둑 2~9점, 덤 6.5집.
- **정통 규칙** — 활로·따내기·자충수 금지·패(코) 금지·연속 패스 후 계가. 한국 룰 기준 집·사석·덤 계산, 사석 지정과 자동 추정, 계가 확정.
- **대국 보조** — 무르기, 힌트, 한 수 쉼(패스), 형세 판단, 기권, 대국 중 이어두기(자동 저장).
- **사활 · 묘수 12선** — 정해 트리가 검증된 12문제. 힌트·처음부터·정답 보기·문제 목록, 풀이 완료 기록.
- **기보 · 복기** — 끝난 대국은 최근 20판까지 자동 저장. 한 수씩 되짚기, 자동 재생, 슬라이더 이동, 기보 삭제.
- **상점(체험용 가상 상점)** — 실제 결제가 발생하지 않으며 체험 코인으로만 이용: 바둑 패스(30일 체험), 광고 제거, 바둑판 스킨 4종(비자나무·호두나무 다크·백대리석·벚꽃 에디션), 돌 스킨 3종, 체험 코인 충전.
- **효과음** — Web Audio API로 기기 안에서 합성(끄기/켜기 설정 저장).
- **다크 모드** — 기기 설정(`prefers-color-scheme`)을 따릅니다.

### AI에 대한 안내

AI 대국은 **기기 안에서 즉시 두는 내장 전술 엔진**입니다. KataGo 같은 신경망 엔진이나 클라우드 AI가 아닙니다.
즉시 따내기, 단수에 몰린 돌 구출, 자충수 회피, 진눈 보호, 상대 단수 위협, 화점·3~4선 중심의 초반 형태, 난이도별 잡음(1~5단계)과 상급·고수 난이도의 2수 읽기를 사용합니다.

## 데이터와 개인정보

- 서버가 없고, 어떤 정보도 외부로 전송하지 않습니다.
- 모든 기록은 브라우저 `localStorage`에만 저장됩니다: `hs:games`(기보), `hs:puzzles`(사활 풀이), `hs:save`(이어두기 대국), `hs:settings`(효과음·테마), `hs:stats`(전적), `hs:wallet`(체험 코인·보유 스킨).
- 로그인·회원가입·광고·분석 도구·쿠키가 없으며, 이름·전화번호·이메일 같은 개인정보를 받지 않습니다.
- 상점은 체험용 가상 상점으로 실제 결제가 일어나지 않습니다.

## 파일 구성

| 파일 | 설명 |
|---|---|
| `index.html` | 앱 전체(HTML+CSS+JS 단일 파일). 미니앱 원본에서 `<head>` 메타/PWA 링크와 서비스 워커 등록 스니펫만 바꾼 웹 빌드 |
| `manifest.webmanifest` | PWA 매니페스트 — 이름 `한수 · 정통 바둑`, `display: standalone`, `orientation: portrait`, 테마/배경 `#F5EFE2`, 아이콘 4종(any/maskable × 192/512) |
| `sw.js` | 서비스 워커 — 접두사 `hansu-go-`, `CACHE_VERSION = 'v2-playstore'`, 앱 셸 13개 항목(`./`, `./index.html`, `./manifest.webmanifest`, 아이콘 6장, `./play-billing.js`, `./privacy.html`·`./terms.html`·`./support.html`) 오프라인 캐시, 동일 출처 GET만 처리. 페이지는 네트워크 우선, 정적 파일은 캐시 우선 |
| `_headers` | Netlify 응답 헤더 — `/manifest.webmanifest` → `application/manifest+json; charset=utf-8`, `/sw.js`·`/`·`/index.html` → `no-cache`, `/icons/*` → `max-age=86400` |
| `icons/` | `icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png`, `apple-touch-icon.png`(180), `favicon-32.png`(32) — 느티나무 빛 바탕(`#D9B478`)에 9줄 격자와 검은 돌·흰 돌 |

## 배포 / 운영 메모

- 정적 호스팅이면 어디든 그대로 올릴 수 있습니다(Netlify 무료 플랜, 폴더 그대로 배포).
- `manifest.webmanifest`의 `start_url`·`scope`, 서비스 워커 경로는 모두 상대 경로(`./`)입니다.
- Play 스토어 패키지의 `index.html`에는 `<link rel="canonical">`, `og:url`, `og:image`, `twitter:image` 같은 도메인 종속 주소를 넣지 않습니다(아이콘은 상대경로만 사용).
- 법적 고지 공개 주소 — GitHub Pages: `https://ahnhyeongjun-apps.github.io/app-legal-pages/hansu-go/privacy.html` (약관 `…/terms.html`, 고객지원 `…/support.html`).
- 앱을 크게 바꿔 다시 배포할 때는 `sw.js`의 `CACHE_VERSION`을 올려 주세요(현재 `'v2-playstore'`).
- PWA 설치(홈 화면에 추가)는 HTTPS(또는 localhost)에서만 동작하며, 서비스 워커 등록 스니펫도 HTTPS/localhost에서만 조용히 등록됩니다.
