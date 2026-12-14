#!/bin/sh
# New Year Builder 에셋 굽기 — 11 Christmas 의 build-assets.sh 를 New Year 폴더 구조로 줄였다.
# 원본(3000² 안팎, 장당 수 MB)을 그대로 못 쓰므로 팔레트 썸네일 / 캔버스 미리보기 / Edit panel 프레임 / 합성 바탕을 따로 만든다.
#
# 에셋 id = <이름><에디션><톤>   (builder-app.js 의 ASSET_GROUPS · EDITIONS · TONES 와 맞춘다)
#   에디션 : (없음) = New Year, -lunar = Lunar New Year (같은 구도에 컬러만 바꾼 컷)
#   톤     : (없음) = Light,    -dark
#   예) kv-01 · kv-01-dark · kv-01-lunar · kv-01-lunar-dark
#
# source/ 놓는 자리 (파일 이름 = 에셋 id + .png)
#   main theme/text/<id>.png        Main Theme — 글자 있는 컷 (팔레트 타일용)
#   main theme/notext/<id>.png      Main Theme — 글자 없는 컷 (캔버스·다운로드 바탕, 그 위에 Text 로 쓴다)
#   product type/product/<id>.png   Product Type — 제품 있는 컷 (팔레트 타일용)
#   product type/noproduct/<id>.png Product Type — 빈 무대 (제품·오브젝트를 얹는 바탕)
#   object/*.png                    오브젝트 (투명 PNG) — 목록은 builder-app.js 의 OBJECTS
#   product/{tv,wm,ac,ref}.png      (선택) Product 예시 제품 — 이미 구운 것이 public/assets/new-year/product/ 에 있다
#
# 원본이 없는 박스는 건너뛴다(빈 박스로 남는다). 구운 목록은 manifest.json 에 적는다 — 빌더가 이걸 읽는다.
# 에셋이 확정되기 전에는 scripts/make-placeholders.py 가 source/ 에 임시 컷을 만든다 (진짜 원본은 덮어쓰지 않는다).
#
#   sh scripts/build-assets.sh
set -e
cd "$(dirname "$0")/.."
SRC=source
OUT=public/assets/new-year
mkdir -p "$OUT/image" "$OUT/object" "$OUT/product"

# 캔버스 미리보기 창 — 원본 한 변 대비 만분율 (x y w h). builder-app.js ASSET_GROUPS 의 view 와 맞춘다
VIEW="2500 3750 5000 2500"

size_of() { sips -g pixelWidth "$1" | awk '/pixelWidth/ {print $2}'; }
height_of() { sips -g pixelHeight "$1" | awk '/pixelHeight/ {print $2}'; }
MANIFEST=""
add_manifest() {
  MANIFEST="$MANIFEST${MANIFEST:+,}
  { \"id\": \"$1\", \"w\": $2, \"h\": $3 }"
}

# 팔레트 타일 — 미리보기 창 가운데를 같은 높이로 1200:718 로 잘라 280×168
# 사용법: tile <원본> <출력> <x> <y> <w> <h>
tile() {
  n=$(size_of "$1"); vx=$3; vy=$4; vw=$5; vh=$6
  tw=$((vh * 1200 / 718))
  sips -s format jpeg -s formatOptions 85 -c $((n * vh / 10000)) $((n * tw / 10000)) \
    --cropOffset $((n * vy / 10000)) $((n * (vx + (vw - tw) / 2) / 10000)) "$1" --out "$2" >/dev/null
  sips -z 168 280 "$2" >/dev/null
}

# Main Theme KV — 바탕은 원본 그대로 jpg (Edit panel 은 전체, 다운로드가 이 크기로 나간다)
# 사용법: bake_kv <id> → image/<id>.jpg, image/<id>-thumb.jpg
bake_kv() {
  id=$1; text="$SRC/main theme/text/$id.png"; plain="$SRC/main theme/notext/$id.png"
  if [ ! -f "$plain" ]; then
    echo "  - main theme $id 없음 — 빈 박스"
    return 0
  fi
  # 글자 있는 컷이 아직 없으면 글자 없는 컷으로 타일을 만든다
  [ -f "$text" ] || { echo "  ! main theme/text/$id.png 없음 — 글자 없는 컷으로 타일"; text=$plain; }
  # shellcheck disable=SC2086
  tile "$text" "$OUT/image/$id-thumb.jpg" $VIEW
  sips -s format jpeg -s formatOptions 90 "$plain" --out "$OUT/image/$id.jpg" >/dev/null
  add_manifest "$id" "$(size_of "$plain")" "$(height_of "$plain")"
  echo "baked main theme $id"
}

# Product Type 무대 — 캔버스 미리보기는 창만 잘라 그대로, 타일은 제품 있는 컷, frame 은 정사각 전체 1200, stage 는 원본 그대로
# 사용법: bake_view <id>
bake_view() {
  id=$1; tilesrc="$SRC/product type/product/$id.png"; stage="$SRC/product type/noproduct/$id.png"
  if [ ! -f "$stage" ]; then
    echo "  - product type $id 없음 — 빈 박스"
    return 0
  fi
  [ -f "$tilesrc" ] || { echo "  ! product type/product/$id.png 없음 — 빈 무대로 타일"; tilesrc=$stage; }
  set -- $VIEW; vx=$1; vy=$2; vw=$3; vh=$4
  n=$(size_of "$stage")
  tile "$tilesrc" "$OUT/$id-thumb.jpg" $vx $vy $vw $vh
  sips -s format jpeg -s formatOptions 92 -c $((n * vh / 10000)) $((n * vw / 10000)) \
    --cropOffset $((n * vy / 10000)) $((n * vx / 10000)) "$stage" --out "$OUT/$id-preview.jpg" >/dev/null
  sips -s format jpeg -s formatOptions 85 -Z 1200 "$stage" --out "$OUT/$id-frame.jpg" >/dev/null
  sips -s format jpeg -s formatOptions 92 "$stage" --out "$OUT/$id-stage.jpg" >/dev/null
  add_manifest "$id" "$n" "$(height_of "$stage")"
  echo "baked $id"
}

for ed in "" -lunar; do
  for tone in "" -dark; do
    bake_kv "kv-01$ed$tone"
    bake_view "pt-01$ed$tone"
  done
done

# 오브젝트 — 긴 변 800 투명 PNG
for f in "$SRC"/object/*.png; do
  [ -f "$f" ] || continue
  sips -Z 800 "$f" --out "$OUT/object/$(basename "$f")" >/dev/null
  echo "baked object $(basename "$f")"
done

# Product 예시 제품 — 긴 변 1200 (작으면 그대로)
for n in tv wm ac ref; do
  f="$SRC/product/$n.png"
  [ -f "$f" ] || continue
  if [ "$(size_of "$f")" -gt 1200 ] || [ "$(height_of "$f")" -gt 1200 ]; then
    sips -Z 1200 "$f" --out "$OUT/product/$n.png" >/dev/null
  else
    cp "$f" "$OUT/product/$n.png"
  fi
  echo "baked product $n.png"
done

printf '[%s\n]\n' "$MANIFEST" > "$OUT/manifest.json"
echo "manifest: $OUT/manifest.json"
