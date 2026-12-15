#!/bin/bash
# webmatte.sh <source 폴더> <key>  — 앞 레이어 알파(front/front-<사이즈>.mov) → 빌더용 흑백 모양 영상 matte-<사이즈>.mp4 (흰색 = 문구보다 앞)
SRC="/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source/$1/front"
O="/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/public/assets/memberdays/video/$2"
for s in 1080x1920 1080x1350 1080x1080 1920x1080; do
  f=$(ls "$SRC"/front-$s.mov "$SRC"/front-3840x2160.mov 2>/dev/null | head -1)
  [ "$s" = 1920x1080 ] && [ -f "$SRC/front-1920x1080.mov" ] && f="$SRC/front-1920x1080.mov"
  [ -f "$f" ] || { echo "no $s"; continue; }
  ffmpeg -v error -y -i "$f" -vf "alphaextract,scale=${s%x*}:${s#*x},format=yuv420p" -c:v libx264 -crf 24 -preset slow -an -movflags +faststart "$O/matte-$s.mp4"
done
echo "$2 matte $(du -ch "$O"/matte-*.mp4 | tail -1 | cut -f1)"
