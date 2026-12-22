# Memberdays 2027 빌더 — 작업 인수인계 (2026-12-16 기준)

다른 계정/새 세션에서 이어 할 때 이 파일부터 읽는다. 자세한 기록은 `VIDEO-TEST-NOTES.md`, 스크립트 사용법은 `scripts/video/README.md`.

## 한눈에

- **무엇:** LG Memberdays 2027 배너 빌더(Express, `npm start`, 포트 3015)에 **영상 편집 모드**를 붙인 것.
  왼쪽 Dynamic Assets 에서 영상을 고르면 → 가운데 미리보기(재생·타임라인·자르기) → 오른쪽에서 문구 편집 → Download MP4.
- **방식:** AE 로 **문구 없는 영상(plate)** 을 렌더해 두고, 문구는 브라우저 캔버스로 원본 시간·자리·효과대로 그린다.
  내보내기는 브라우저가 문구 PNG(효과 구간은 프레임마다)를 만들고 서버 ffmpeg 가 얹는다 (`lib/videoRender.ts`).
- **배포:** GitHub `contentfactoryhsad-blip/memberdays` (main) → Railway 자동 배포 → `lg-md-builder.lge-d2c.com`
  (DNS: Namecheap, `lge-d2c.com` 의 CNAME). 커밋·푸시하면 끝. 처음 연결 때 502 가 났었음 — 지금 상태는 확인 필요.
- **사용자:** 한국어로 설명. 원본과 "정확히 비교"해서 맞추는 걸 중요하게 봄. 작업 끝나면 커밋·푸시까지.

## 영상 목록 (왼쪽 Dynamic Assets, 3구역)

| 구역 | 영상 | data.json key | 원본 폴더 |
|---|---|---|---|
| 01-Pre KV | Pre KV | `pre-kv` | `source/01-Pre KV/01-Video/` |
| 02-Main KV | Main KV | `main-kv` | `source/02-Main KV/01-Video/` |
| 03-Shorts | 01 teaser-a … 14 washingmachine (14개) | teaser-a, teaser-b, countdown-a/b, joinmember, promotion, benefits, benefits-b, stanbyme2, xboom, cinebeam, gamingmonitor, instaview, washingmachine | `source/03-Shorts/<NN-이름>/` |

- 사이즈 4개: 1080×1920 · 1080×1350 · 1080×1080 · 1920×1080
- 웹용 파일: `public/assets/memberdays/video/<key>/` (plate·poster·strip·thumb·data.json, 있으면 matte)
- `source/` 는 git 에 안 올림 (AE 원본·plate·front, 수십 GB)

## 지금까지 끝난 것

1. 16개 영상 모두 빌더에 있음 (문구 위치·크기·색·줄간격·정렬 = 원본에서 잰 값)
2. **원래 문구 효과 재현** — data.json 블록 `anim` (pop·rise·roll·char·slide·blur·wipe·fadeu·counter·track·rot·fadeAll·delay)
   - 값: `scripts/video/anims.json` → `python3 scripts/video/apply-anim.py [key]` (Shorts·Pre KV) / Main KV 는 `configs/02-main-kv.json`
   - 속도는 매 프레임 드러난 양을 원본과 비교해 맞춤 (`scripts/video/speed-compare.py`)
3. **Main KV 숫자 1000$ → 700$ 편집 가능** (블록 kind:'counter', 문구 1줄=시작 값, 2줄=끝 값)
4. **문구가 손·판 뒤로** (Pre KV, Benefits A/B) — AE 에서 문구보다 위 레이어만 렌더한 matte-<size>.mp4, 블록 `behind:true`
5. **글자 두께** 블록마다 `thin` (+ 깎기 / − 덧칠) — `scripts/video/weight/measure-weight.py`, 1080×1920·1920×1080 은 사이즈별로 잼
6. Pre KV 1920 카메라 휙 이동 구간: 이동 경로 + 모션 블러
7. 미리보기·다운로드 모두 확인 (다운로드 테스트: `scripts/video/export-test.mjs`)
8. **Benefits A/B 스티커 편집** — 미리보기에서 스티커 클릭 → 점선 가이드·×(삭제)·모서리(크기)·끌기(위치), 오른쪽 Stickers 목록에서 Restore/Reset
   - AE 복사본 `builder-sticker-ae27.aep` (`scripts/video/ae/sticker-prep.jsx`) → 스티커별 알파 mov + 스티커 뺀 `empty-<size>.mp4`
   - `python3 scripts/video/stickers.py [benefits benefits-b]` → `stickers/<size>-<k>.webp` 판 + data.json `stickers`·`empty`
10. **Pre KV 로고 → 나라 로고 바꾸기** — 스티커처럼 로고를 골라 Default / Hungary 1·2 / Thailand 1·2 중에서 바꿈 (목록에 그림 + 이름)
   - AE 복사본 `logo-work-ae27.aep` → 로고만 켠 알파 mov + 로고 끈 `nologo-<size>.mp4` → `python3 scripts/video/logo.py`
   - 결과: `pre-kv/logo/<size>-<k>.webp`, `pre-kv/empty-<size>.mp4`, `_logos/<hu|th>-<n>.png` (흰색으로), data.json `stickers` 에 `logo: true`
   - 나라 로고는 원래 로고가 다 나타난 자리에 비율 맞춰 서서히 나타남 (첫 로고는 원래 로고가 나갈 때 서서히 사라짐)
   - 스티커 회전: 가이드 위 가운데 동그라미를 끌어 돌림 (edits.stickerRot, 45° 근처에서 맞춤). AE 에서 두 레이어로 이어진 스티커(화살표 등)는 한 스티커로 묶음
   - 바꿔 넣은 스티커 크기는 원래 스티커가 가장 크게 보일 때 칸 하나로 고정 (튀어나오며 커지는 동안만 따라감)
9. 왼쪽 바 Dynamic Assets 탭 숨김 — 영상은 Select Visual Type › Video 에서만 (`SHOW_VIDEO_RAIL`)
11. **Static › Pre KV 에 KV 01 넣음** (2026-12-21) — Figma 「2027 MD Contents Builder」 KV Image 페이지 KV_01 프레임(4000×4000)
   - `public/assets/memberdays/kv/pre-kv-01.jpg` (2000×2000 미리보기) · `pre-kv-01-thumb.jpg` (왼쪽 칸 16:9)
   - 코드: `public/builder-app.js` `PRE_KV_LIBRARY` — KV 02 등 더 넣을 때 여기 한 줄씩 추가. 나머지 Static 칸은 아직 빨간 더미
12. **Static › Main KV 에 KV 02 넣음** (2026-12-22) — 같은 Figma 페이지 KV_02 프레임. `MAIN_KV_LIBRARY`
   - 썸네일 확대: 왼쪽 칸(`<id>-thumb.jpg` 16:9)·라이브러리 카드·Selected assets(`<id>-card.jpg` 4:3, 카드를 꽉 채우고 바둑판 배경 없음)는 그림이 칸을 거의 채우게 가운데를 잘라 확대.
     Figma 이미지 레이어에는 빈 여백이 있어 보이는 그림 영역을 따로 재서 자름. 가운데 미리보기(`<id>.jpg`)는 KV 전체 그대로
   - 라이브러리 항목에 `card` (선택) 추가 — `public/lib/assetLibrary.js` 카드는 `card || thumb`
13. **KV 미리보기 기본 = 닷컴 메인 배너 PC 1920×720** (2026-12-22) — KV 를 고르면 가운데 미리보기가 정사각 KV 대신
   `lgcom-ST0001-pc-1920x720` 레이아웃 (카피·CTA·T&C 왼쪽, KV 그림 오른쪽). 사이즈 미리보기와 같은 `drawSlot` 으로 그림
   - 코드: `public/builder-app.js` `renderKvBanner` · `drawKvSlot`. Copy 패널을 고치면 미리보기도 바로 바뀜
14. **KV 를 매체 사이즈 전부(209개)에 적용** (2026-12-22) — Figma KV Image 페이지 › Banner › Light mode 판처럼,
   Select Channel 에서 매체를 고르면 사이즈마다 KV 를 깔고 Copy 를 얹어 보여 주고, Final 다운로드 ZIP 에도 KV 가 들어감
   - KV 자리: `public/lib/kvArt.js` `KV_ART` — 각 매체 판(`…-light`) 심볼 안 "Image" 인스턴스의 x·y·한 변을 Figma 에서 읽어 옴
     (빌더 사이즈 key 로 맞춤: Figma `pmaxd2c-…` = 빌더 `pmax-d2c-…`, `ecrm-…-nt` = `ecrm-1200x1200-2`·`ecrm-1200x520`, `thin-` 빠짐 등)
   - KV 가 다 덮지 못하는 곳은 KV 가장자리 색(`kvItem` 세 번째 값, KV 01 `#c13238` · KV 02 `#bc4a4b`)으로 채움
   - 글자 배치는 빌더 사이즈 틀 그대로 — Figma 판과 다른 곳: LG.com ST0007(342×228 · 656×436)은 Figma 에 글자가 없는데 빌더 미리보기엔 글자가 얹힘
     (LG.com 다운로드는 원래 이미지만)
15. **Edit panel Copy · Design 켜고 끄는 옵션을 토글 스위치로** (2026-12-22) — Eyebrow · Subcopy · CTA button · Disclaimer · Indicator · Logo · Icons.
   토글이 오른쪽 끝에 있고, 끄면 그 아래 입력 칸·로고 고르기·아이콘 설정이 숨겨짐 (`public/lib/channelCopy.js`, `.cc input.cc-check` in `builder.css`)
   - Indicator 토글은 뺐다 (요청). LG.com 인디케이터는 늘 켠 채 (`cs.show.indicator = true`)
16. **Pre KV KV_01 그림·로고 분리 + KV Logo 옵션** (2026-12-22) — Figma KV_01(17:13) 이 그림(`PRE KV_01 · GPT 배경 확장`)과 `logo` 레이어로 나뉨.
   `kv/pre-kv-01.jpg` 는 로고 없는 새 그림. 로고 자리는 4000 기준 [1634, 2004, 716, 100] (Figma logo 레이어).
   Design 맨 위 **KV Logo**: 켜고 끄기 · 탭(Default · Thailand · Hungary · Upload) + 작은 썸네일 한 줄로 고르기 · Size 60–140%. 로고 목록은 Figma KV Image 페이지 **LOGO 섹션(88:14069)** 그대로 (`kv/logo/`):
   Default 4개(`md-wide-white`·`md-wide-red` SVG, `md-stack-white`·`md-stack-red` PNG — 기본은 가로형 흰색), Thailand 2개(`th-1`·`th-2`), Hungary 2개(`hu-1`·`hu-2`, 빨강),
   Upload(PNG·SVG·WebP 를 data URL 로 `state.copy.kvLogo.upload` 에 둔다).
   `builder-app.js` `kvArt`/`kvCompose` 가 그림+로고를 한 장으로 합쳐 모든 사이즈·KV 미리보기·ZIP 에 쓴다. 상태는 `state.copy.kvLogo`.
   card·thumb 는 기본 로고를 얹어 다시 만듦. Main KV(KV_02)는 아직 로고가 그림에 들어 있어 이 칸이 안 나온다
   - 2026-12-22 수정: 로고를 2000px 그림에 미리 합치지 않고 사이즈 캔버스마다 그 크기로 그린다 (`drawSlot` `opts.afterArt` → `drawKvLogo`) — 큰 사이즈에서 흐려지던 것 해결.
     `md-wide-white.svg` 에 남아 있던 Figma 섹션 회색 바탕(#444444) 제거.
   - 로고는 한 번씩만 보이고 **Color(White · Red, 올린 로고는 Original 도)** 를 따로 고른다. 기본 로고는 색별 파일, 나라·업로드 로고는 칠해서(`kvTint`) 만든다. 상태 `kvLogo.color`
   - 로고 크기·위치: **Size · Left·Right · Up·Down 숫자 칸** (가운데 눈금 = 기본값, 끌기·클릭·화살표 키, 두 번 누르면 기본값) + **위 · 아래 버튼**(한 번에 0.5, 가운데 ● = 원래 자리. 좌우 버튼은 빼기로 함). 위치는 KV 한 변의 ±10% (`kvLogo.x`·`kvLogo.y`), KV 기준이라 모든 사이즈에서 같은 자리로 옮겨진다
   - Reset 버튼(`.cc-reset` — Reset to placeholder, Reset size & position)을 테두리·아이콘 있는 작은 버튼으로. 쓸 수 없을 땐 회색 바탕
   - **Text mode**(Light · Dark)를 Design 에서 **Copy 그룹 맨 위**로 옮김 (글자색이라 문구와 같이)
   - 3 단계 이름 `Edit Image & Copy` → **`Select Channel`** (`builder-app.js` `STEPS`, `home.html` 저장 목록)
   - Pre KV 라이브러리 = Figma PRE KV 프레임 **KV_01 · KV_02 · KV_03** 세 장. KV_02 · KV_03 은 `PRE KV_0N · GPT 배경 확장` 그림(KV_02 102:14032, KV_03 100:14032), 로고 자리 [1619,2094,782,109], 바탕색 KV_02 #b72e32 · KV_03 #b73235. `kv/pre-kv-0N.jpg`(2000²) · `pre-kv-0N-card.jpg`(기본 로고 얹어 자름)
   - **KV 가이드 맞추기** (`kvFitArt`): Figma KV 프레임 Guide › Safe Area = 4000 기준 [1600,1600,800,800] → 매체 판(KV_ART)에 깔면 판의 Safe Area 와 겹침 (닷컴 1920×720 = 942,29,662). KV 마다 사람이 Safe Area 안에 다르게 있어 너무 위 · 아래로 보였으므로, 각 Pre KV 의 `fit` 정사각(사람 범위 + 로고 자리)을 판 Safe Area 에 꼭 맞춰 깐다. KV_01 [1624,1614,756] · KV_02 [1619,1763,782] · KV_03 [1619,1742,782]. Main KV 는 방 틀이 이미 맞아 있어 fit 없음
   - 3 단계(Select Channel)에 들어올 때 고른 매체가 없으면 **LG.com 을 기본으로 고름** (`DEFAULT_CHANNEL`, `goStep`) — 바로 LG.com 사이즈 미리보기 · OK 가능. 다른 매체는 더 누르거나 LG.com 을 다시 눌러 뺀다
   - KV 라이브러리 칸(Pre KV · Main KV 등)은 에셋을 고르자마자 **3 단계로 바로** — "Edit Image & Copy" 안내 화면 없이 매체 목록 + LG.com 선택 + 우측 Copy 펼침 (`selectAsset`, `syncViewedAsset`)
   - **KV 로고가 카피 · CTA 와 겹치는 사이즈는 로고를 자동으로 뺌** (`kvLogoHitsCopy`) — 옵션 UI 없이. 판정은 그 사이즈의 Figma 카피 줄 · CTA 자리와 로고 자리(크기 · 위치 조절 반영)가 겹치는지. 지금 기준 KV_01 6개 · KV_02 11개 · KV_03 10개 사이즈 (208개 중) — 예: lgcom ST0007 342×228 · 656×436, CM0001 LNB, twitch 320×50, rakuten 120×90 · 234×60
   - **KV 바탕 연장**: KV 정사각 밖(가로로 긴 배너의 좌우 등)을 단색 대신 그림 가장자리를 뒤집어 늘려 채움 (`drawSlot` opts.mirror → `drawArtMirrored`, 업로드 이미지와 같은 방식) — 정사각 끝이 경계선으로 보이던 것 해결

## 남은 것 / 확인할 것

- 1080×1350 · 1080×1080 글자 두께는 아직 세로 값을 그대로 씀 → 필요하면 `SIZE=1080x1350 python3 scripts/video/weight/measure-weight.py <jobs> <작업폴더>`
- Railway 배포 상태(502 났던 것) 확인
- 원본과 다른 점(의도): 글리치·블러 같은 특수효과는 흉내만, Countdown 두 문구는 로고 겹침으로 두께를 보통 값으로
- 빌더 모음 페이지(builder-hub.lge-d2c.com) 에 Memberdays 카드 넣을지 사용자 결정 안 남

## AE 작업 주의 (이 맥)

- After Effects 2027, osascript `DoScriptFile` 로 ExtendScript 실행. 결과는 파일로 씀 (osascript 는 값 안 돌려줌)
- 설정 "스크립트가 파일을 쓰고 네트워크에 액세스하도록 허용" 켜져 있어야 함
- **원본 .aep 는 건드리지 않음.** 작업용 `builder-work.aep` → 문구 끈 `builder-work-ae27.aep`(새 이름으로 저장해야 저장됨, AE25 형식) / 앞 레이어용 `builder-front-ae27.aep`
- AE 에 저장 안 한 프로젝트가 열려 있으면 절대 닫지 말고 바탕화면에 저장 (`scripts/video/ae/save15.jsx` 처럼)
- 렌더: `aerender -project X -rqindex N -sound ON -mfr OFF 100` (MFR 켜면 Camera Raw 에서 죽음). `scripts/video/render-batch.sh`
- AE 스크립트 모음: `scripts/video/ae/` (prep-mk = final 컴프 렌더큐, front-batch = 앞 레이어, num-off = 숫자 끄기, anim-dump/fx-batch = 효과 조사)

## 확인 도구 (크롬 headless, 설치 없음)

- `scripts/video/vcheck.mjs '<jobs JSON>'` → 빌더 화면 캡처, `scripts/video/cmp-frames.py` 로 원본과 나란히
- 서버가 떠 있어야 함: `npm start` (http://localhost:3015)
