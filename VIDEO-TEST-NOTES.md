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

---

## 2026-12-15 — 01-Pre KV · 02-Main KV 추가, 목록 3구역

source/ 폴더가 01-Pre KV / 02-Main KV / 03-Shorts 로 다시 정리됨 → 왼쪽 Dynamic Assets 도 같은 3구역 (구역마다 접기·펼치기).
Shorts 14개의 원본 경로는 이제 `source/03-Shorts/<NN-이름>/` (scripts/video/configs 의 옛 경로는 다시 돌릴 때 고쳐 쓴다).

### 작업 방식 (Shorts 와 다른 점)
- 렌더 대상은 `(modify)` 컴프가 아니라 `final` 폴더 컴프 (Main KV 1080×1080 의 modify 컴프가 1920×1080 크기라서)
- Pre KV `final` 1920×1080 컴프는 4K(3840×2160) → 렌더 후 1920×1080 으로 줄여 plate 로 씀. 원본 납품 1920×1080 도 실제로는 4K 파일
- aerender 가 Camera Raw 에서 자꾸 죽음 (매번 다른 프레임) → `-mfr OFF` (한 프레임씩) 로 안정. render-batch.sh 에 반영
- 측정: `scripts/video/build-video3.py` + configs/01-pre-kv.json · 02-main-kv.json
  - Pre KV 는 레이어 시간 ≠ 보이는 시간 (빨간 판이 덮고 열림) → 0.1초 간격 diff 로 잰 보이는 구간(`win`)을 씀
  - 여러 줄 정렬: AE 단락 정렬(7413 왼쪽 · 7414 오른쪽 · 7415 가운데)을 data.json `align`·`ax` 로 → 빌더가 그대로 따름

### 원본과 다른 점
- 문구 효과는 모두 페이드 (Main KV: 단어가 하나씩 나오는 "Experience LG…", "here" 가 커지는 효과, Benefits→Saving 굴러 바뀌기 / Pre KV: 아래에서 올라오기 등)
  → 다음 단계에서 AE 키프레임을 읽어 원래 효과 재현 예정
- Pre KV "Enjoy big savings" 앞을 봉투 든 손이 지나가고, 장면 전환 때 빨간 판이 문구를 덮는데 빌더에서는 문구가 위에 보임
  → 다음 단계에서 "앞 레이어" 영상을 따로 렌더해 겹치는 방식 예정 (07 Benefits 도 같이)
- Main KV 1000$→15$ 굴러가는 숫자는 영상에 남김 (편집 불가)
- Pre KV 엔딩 "Only at LG.com": AE 레이어 정보는 LGEI Text-Light 로 나오지만 화면은 LG Headline Regular + Bold(LG.com) → 화면 기준으로 맞춤
- Pre KV 세로 3사이즈는 시작 0.5초에도 "Only at LG.com" 이 있음 → 5번 장면에 블록 2개 (시작·끝)
- Pre KV 1920×1080 은 "An invitation to" | "LG Member Days" 가 좌우로 떨어진 두 덩어리 → 블록 2개
- Main KV 1080×1080 원본 납품본은 15.0초 (다른 사이즈 15.35초) — 빌더는 AE 컴프 길이(15.35초)

## 2026-12-15 — 2단계: 원래 문구 효과 재현 (Main KV 먼저)

- data.json 블록 `anim { in, out }` — fade · cut · pop(탄성, 단어/줄) · rise(아래에서, 매트로 가림) · roll(줄 굴림) · counter(숫자 굴리기)
  - spread/stagger 로 단어·줄 차례, `track [[t,dx,dy]…]` 로 화면에서 따라 움직임 (방이 들어올 때 벽 숫자)
  - 값은 AE(Animation Composer 프리셋·키프레임) + 원본 프레임 비교로 맞춤 (configs/02-main-kv.json 의 anim)
- 내보내기: 효과 구간만 브라우저가 프레임 PNG(seq) 로 만들어 보내고 서버가 영상 fps 로 얹음. 나머지는 정지 PNG + fi/fo 페이드
  - /api/video/render 만 JSON 한도 80MB (server.ts)
- Main KV 숫자 1000$ → 700$ 편집 가능: AE 에서 room7 의 rolling-numbers-comp 를 끄고 plate 다시 렌더 (숫자 있는 옛 plate 는 plate-withnum/)
  - 블록 kind:'counter', 문구 첫 줄 = 시작 값, 둘째 줄 = 끝 값. scripts/video/measure-counter.py 로 크기·자리·경로 측정

## 2026-12-15 — 3단계·효과 다듬기·글자 두께

- 새 효과: 글자 하나씩(char) · slide(늘어난 채 밀려 들어옴) · blur(흐리게 떠오름) · wipe(왼→오 스르륵, Pre KV 1920 만) · fadeu(글자별 페이드) · rot(기울어진 채) · fadeAll · delay
  - 효과 값: scripts/video/anims.json → apply-anim.py (사이즈별은 _bySize, 경로는 track — measure-track.py)
  - 속도 확인: 매 프레임 드러난 양(%)을 원본과 비교해 맞춤 (차이 0.03초 안팎)
- 앞 레이어(3단계): Pre KV · Benefits A/B — AE 복사본 builder-front-ae27.aep (문구보다 아래 레이어 끔) → 알파 렌더 front/*.mov
  → webmatte.sh → matte-<사이즈>.mp4. 블록 behind:true 만 그 모양만큼 문구를 지움 (미리보기·내보내기 같음)
- 글자 두께: 브라우저와 AE 두께가 문구마다 달라서 블록마다 thin (+ 깎기 / − 덧칠) — scripts/video/weight/measure-weight.py
  (원본·문구없는 영상에서 글자가 덮은 양 = 빌더 문구 캔버스 알파 합). Shorts 의 Only at LG.com 은 원본이 10% 두꺼워 덧칠,
  Pre KV Bold · Benefits "All these benefits" 는 15~26% 두꺼워 깎음. Countdown 두 곳은 로고 겹침으로 측정값이 튀어 0.004
- 2026-12-16: Pre KV 1920 3.6~4.3초 카메라 휙 이동 — 문구 두 개에 이동 경로(track, 화면 밖으로 나가는 경로는 끝 값 유지) + 빠르게 움직일 때 모션 블러(셔터 반 프레임)
  미리보기 앞 레이어 깜빡임: 재생 중엔 matte 영상을 다시 찾지 않고 재생 속도로 맞추고, 마지막 정상 프레임을 붙잡아 씀
  글자 두께는 사이즈별로 (SIZE=1920x1080 measure-weight.py) — 1920 전용 블록(LG Member Days)이 빠져 두꺼워 보였던 것
