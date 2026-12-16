#!/bin/bash
# webassets.sh <source 폴더> <key>  — plate 원본으로 웹용 영상·포스터·필름스트립·썸네일
SRC="/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source/$1/plate"
O="/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/public/assets/memberdays/video/$2"
mkdir -p "$O"
for s in 1080x1920 1080x1350 1080x1080 1920x1080; do
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$SRC/plate-$s.mp4")
  ffmpeg -v error -y -i "$SRC/plate-$s.mp4" -c:v libx264 -crf 20 -preset slow -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 160k "$O/plate-$s.mp4"
  # 마지막 프레임 (끝까지 로고가 그려지는 영상이 있다 — videoMode.js viewT 와 같은 시점)
  ffmpeg -v error -y -sseof -0.5 -i "$O/plate-$s.mp4" -update 1 -q:v 3 "$O/poster-$s.jpg"
  ffmpeg -v error -y -i "$O/plate-$s.mp4" -vf "fps=30/$dur,scale=-2:96,tile=30x1" -frames:v 1 -q:v 5 "$O/strip-$s.jpg"
done
ffmpeg -v error -y -i "$O/poster-1080x1920.jpg" -vf scale=360:-1 -q:v 3 "$O/thumb.jpg"
echo "$2 done $(du -sh "$O" | cut -f1)"
