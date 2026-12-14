#!/bin/bash
# cmpview.sh <폴더> <사이즈 1080x1920> <초> <출력>  — 원본 | 문구없는 영상 | 차이
SRC="/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source/$1"
o=$(ls "$SRC"/*"${2/x/×}".mp4 | head -1); p="$SRC/plate/plate-$2.mp4"
ffmpeg -v error -y -ss $3 -i "$o" -ss $3 -i "$p" -filter_complex "[0]scale=-2:400[a];[1]scale=-2:400[b];[0][1]blend=all_mode=difference,scale=-2:400,eq=brightness=0.2:contrast=3[c];[a][b][c]hstack=3" -frames:v 1 "$4"
