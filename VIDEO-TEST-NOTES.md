# 영상 편집 테스트 메모 — 05-joinmember (2026-12-14 시작)

영상 소스(AE)를 빌더에서 사용자가 직접 어디까지 고칠 수 있는지 시험한다.
대상: `source/05-joinmember/AE/2603-md-social-shorts-joinmember/2603-md-social-shorts-joinmember.aep`
(원본 aep 는 건드리지 않고 복사본으로 작업한다)

## 먼저 하는 것
1. 문구 수정 — 사용자가 오른쪽 Edit panel 에서 직접
2. 사이즈 — 1080×1920 먼저, 이후 1080×1080 · 1080×1350 · 1920×1080

## 구조
- 왼쪽: 영상 타입(사이즈) 썸네일
- 가운데: 영상 미리보기 (재생 가능, 문구가 실시간으로 겹쳐 보임)
- 오른쪽: 문구 블록 목록 — 원래 나오던 시간(초) 순서, 누르면 그 초로 이동. 문구·크기·위치 수정
- 바탕 영상 = AE 에서 텍스트 레이어만 끄고 렌더한 "문구 없는 영상" (기본값)
- 기본 문구·폰트·크기·색·위치·등장/퇴장 시간 = AE 텍스트 레이어에서 뽑은 JSON
- 다운로드 = 브라우저가 문구를 투명 PNG 로 → 서버 ffmpeg 가 해당 초에 얹어 mp4 (AE 없이 Railway 에서도 동작)

## 원본과 다른 점 (의도된 차이)
| 항목 | 원본 (AE) | 빌더 |
|---|---|---|
| 문구 등장 효과 | Animation Composer 글리치/깨지며 나타나는 효과 ("Fre..", "Unlock e.." 같은 중간 프레임, 흔들림·분할) | **페이드 인 / 페이드 아웃** — 원래 등장·퇴장 시간은 그대로 유지. 글리치는 재현하지 않는다 |
| 문구 렌더 | AE 텍스트 엔진 | 브라우저 (LG EI Headline 웹폰트) — 자간·행간이 미세하게 다를 수 있음 |
| LG Member Days 로고 | `opening.mp4` 푸티지 (텍스트 레이어 아님) | 바탕 영상에 그대로 남음 — 수정 불가 |
| 글자 굵기 | AE 렌더 | 브라우저 렌더가 원본보다 아주 약간 얇아 보임 (위치·크기는 원본과 맞춤, 2026-12-14 나란히 비교) |
| Join / Our Membership 퇴장 | 10.88초부터 opening.mp4 로고 애니메이션이 위를 덮음 | 10.88초에 페이드 아웃 |

## 만든 것 (2026-12-14)
- AE: 원본 aep 는 그대로. `joinmember-builder-work-ae27.aep` (AE 2027 저장본) 에서 텍스트 레이어 28개(7종 × 4사이즈)만 끄고 렌더
  - 렌더 결과: `source/05-joinmember/plate/plate-<사이즈>.mp4` (원본 화질)
- 웹용: `public/assets/memberdays/video/joinmember/` — plate(웹 인코딩), poster, thumb, `data.json`(문구·폰트·크기·위치·시간)
  - 위치는 원본 영상과 문구 없는 영상을 비교(diff)해서 잰 값
- 화면: `public/lib/videoMode.js` (+ builder.css 의 `.vd-*`), builder-app.js 는 타일·클릭·다운로드만 연결
- 내보내기: `POST /api/video/render` → `lib/videoRender.ts` (ffmpeg). Railway 는 nixpacks.toml 에 ffmpeg 추가
- 문구 줄 (1080×1920 기준): 1장면 Free Shipping / Just for Members (3.27–4.94s) · 2장면 Unlock Exclusive / Member-only Discounts (8.28–9.94s) · 3장면 Join / Our Membership (9.94–10.88s) + Only at **LG.com** (9.94–12.81s)

## 편집 기능 (2026-12-14 추가)
- 타임라인: 필름스트립(`strip-<사이즈>.jpg`, 30칸) + 노란 손잡이
- 자르기 = **고른 구간을 빼고 앞뒤를 이어 붙인다** (사용자 결정 — 고른 구간만 남기는 방식이 아님). 지금은 한 구간만
  - 미리보기: 재생 중 그 구간을 건너뛴다. 문구가 통째로 빠진 장면은 Edit panel 에 흐리게 + "cut"
  - 소리: 결과 영상 끝 1초 페이드 아웃 + 이음매 0.06초 짧은 페이드(틱 방지) — 미리보기(videoMode.js)와 내보내기(videoRender.ts) 같은 값
- 툴바: 되돌리기/다시하기(⌘Z/⇧⌘Z), Start over, 줌(기본 100% = 상자 맞춤의 72%)

## 소리 (2026-12-14 결정)
- 소리는 자르지 않는다 — 음악(효과음 포함 바탕 소리) 한 줄을 처음부터 결과 길이만큼 쓰고 끝 1초만 페이드 아웃
  - 미리보기는 영상(음소거) + 소리용 `<audio>` 를 따로 돌려 결과 시간에 맞춘다
  - 참고: Benefits 처럼 효과음(카메라·스티커 소리)이 바탕 소리에 섞인 영상은, 중간을 자르면 효과음이 화면과 어긋날 수 있다
- 영상 끝까지 나오는 문구(Only at LG.com, Become an LG Member today)는 끝에서 흐려지지 않는다

## 07-benefits-a → 빌더 "Benefits" (2026-12-14)
- AE 작업본: `benefits-builder-work-ae27.aep` (텍스트 3종 × 4사이즈 끔)
  - **원본 aep 의 1080×1350 컴프에 빨간 bg 레이어가 빠져 있다** (1920 컴프에는 있음) → 그대로 렌더하면 납품된 1350 영상과 달리 뒤 프레임이 비친다. 작업본에만 1920 과 같은 bg(8.74s~, 프레임 컴프 바로 위)를 넣어 렌더했다
  - aerender 가 1080×1080·1080×1920 을 중간(약 11.6초)에서 멈춘 적이 있음 → 사이즈별로 다시 렌더하면 됐다
- 문구: 장면1 All these benefits / Only at **LG.com** (8.98–11.24s, 11.24s 에 bg 가 덮음) · 장면2 Become an LG Member today (11.5–13.05s)
- 원본과 다른 점: 원본은 **걸어가는 사람이 문구 앞을 지나간다**(문구가 사람 뒤). 빌더는 문구를 영상 위에 얹으므로 사람 앞에 보인다
- 위치: 1080×1920 에서 잰 값을 기준으로 AE 사이즈별 위치 차이만큼 옮김 (문구에 그림자 효과가 있어 다른 사이즈 diff 측정이 부풀었다)

## 나머지 12개 일괄 추가 (2026-12-14) — 14개 모두 빌더에 있음
- 일괄 스크립트: scripts/video/ (ae-inspect-batch.jsx → ae-prep-batch.jsx → render-batch.sh → build-video2.py <configs/*.json> → webassets.sh → vcheck.py)
  - 텍스트는 프로젝트 전체에서 끔. 예외: 전화 UI 글자(10:30 / Message / Remind me), 알림 배너 컴프(ui1~3) — 화면 디자인의 일부로 남김
  - 렌더 대상 = 사이즈별 `(modify)` 컴프. 사이즈마다 길이·문구 시간이 다른 영상이 있어(StanbyME 2, xboom, InstaView, Benefits B) 문구 시간은 사이즈별로 따로
  - 글자색은 원본 영상의 글자 픽셀에서 뽑는다 (AE 값은 효과로 바뀌는 경우가 있음 — 제품 영상 Meet 줄)
  - 여러 줄 문구는 원본 줄 간격(lh)을 data.json 에 저장
- 영상별 메모
  - 03·04 카운트다운: 1080×1920 외 사이즈는 문구가 든 컴프를 축소해 써서 글자가 원래 작다
  - 06 프로모션: 가운데 카드의 작은 글씨는 AE 에서 빈 줄로 자리를 맞춘 3개 레이어 → 빌더에서는 보이는 줄마다 4블록(April 5 / Up to 30% Off / Join our Membership / Only at LG.com)
  - 제품 영상(09~13): 제품 이름은 로고 이미지라 고칠 수 없고 Meet / during LG Member Days / Only at LG.com 만 편집 (14 세탁기는 "Meet Washing Machine" 이 글자)
  - 측정이 다른 움직임에 섞인 줄은 같은 높이의 다른 사이즈 값으로 보정: gamingmonitor 1920×1080 Meet, instaview 1080×1350 Meet
- zip 은 모두 삭제(압축 해제본과 대조 후). 웹용 에셋 합계 약 300MB
