# 영상 타입 추가 순서 (Join Member · Benefits 와 같은 방식)

source/<폴더>/ 에 완성 mp4 4사이즈 + AE/<zip 풀린 폴더>/<이름>.aep 가 있다고 할 때.
스크립트 안의 경로·이름(AEP, OUT, OUTDIR, 컴프 이름 규칙)은 영상마다 바꿔서 쓴다.

1. **AE 2027 준비**
   - 설정 → 스크립팅 및 표현식 → "스크립트가 파일을 쓰고 네트워크에 액세스하도록 허용" 켜져 있어야 함
   - 열린 프로젝트에 저장 안 한 변경이 있으면 `ae-save-open-project.jsx` 로 바탕화면에 저장 (절대 그냥 닫지 않는다)
   - 원본 aep 는 건드리지 않고 `<이름>-builder-work.aep` 로 복사
2. **구조 뽑기** — `ae-inspect.jsx` (osascript DoScriptFile) → 컴프·레이어·텍스트(문구·폰트·크기·위치·시간) JSON
   - osascript 는 결과를 돌려주지 않으므로 파일로 쓴다
3. **문구 끄고 렌더 큐** — `ae-prep.jsx`: `(modify)` 본편 컴프(들)의 텍스트 레이어만 끄고, render 폴더 컴프마다 큐 추가
   - 원본이 AE 25 포맷이라 **새 이름(…-ae27.aep)으로 저장**해야 저장된다
4. **렌더** — `/Applications/Adobe After Effects 2027/aerender -project …-ae27.aep -sound ON`
   - 중간에 멈춘 사이즈가 있으면 `-rqindex N` 으로 하나씩 다시 (moov atom not found = 덜 된 파일)
   - 원본 납품 영상과 문구 없는 영상을 나란히 비교 — 문구 말고 다른 게 다르면 AE 쪽 문제 (Benefits 1350 bg 누락 사례)
5. **data.json** — `build-video.py <config.json>` (예: `example-benefits.json`)
   - groups: 같은 때 보이는 줄 묶음과 잴 시점(at). 사람이 가리지 않고 문구가 다 보이는 프레임
   - 그림자 효과가 있으면 다른 사이즈 측정이 부푼다 → 1080×1920 값 + AE 사이즈별 위치 차이로 옮김
   - 다른 레이어가 문구를 덮는 시점이 있으면 tOut 을 그 시점으로
6. **웹용 파일** — public/assets/memberdays/video/<key>/
   - plate-<사이즈>.mp4: `ffmpeg -c:v libx264 -crf 20 -preset slow -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 160k`
   - poster-<사이즈>.jpg · thumb.jpg(360폭): 마지막 로고 화면
   - strip-<사이즈>.jpg: `fps=30/<길이>,scale=-2:96,tile=30x1`
7. **타일 추가** — public/lib/videoMode.js 의 `VIDEO_TYPES` 에 한 줄
8. **확인** — `check-ui.mjs` (크롬 DevTools, 설치 없음) 로 원본과 같은 시점 나란히 비교
