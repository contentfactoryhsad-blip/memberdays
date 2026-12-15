#!/bin/bash
# 사용: render-batch.sh <lane 파일>  — 줄마다 "<key>|<ae27.aep>|<첫 rq>|<끝 rq>"
AER="/Applications/Adobe After Effects 2027/aerender"
S=/private/tmp/claude-501/s/953090049543/scratchpad/ae
while IFS='|' read -r key aep a z; do
  plate="$(echo "$aep" | sed 's#/AE/.*#/plate#')"
  for i in $(seq $a $z); do
    for try in 1 2 3; do
      before=$(ls -t "$plate"/*.mp4 2>/dev/null | head -1)
      "$AER" -project "$aep" -rqindex $i -sound ON -mfr OFF 100 > "$S/r-$key-$i.log" 2>&1
      out=$(grep -o "plate-[0-9]*x[0-9]*" "$S/r-$key-$i.log" | head -1)
      f="$plate/$out.mp4"
      if [ -n "$out" ] && ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" >/dev/null 2>&1 && [ -n "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")" ]; then
        echo "$key rq$i $out ok $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")s try$try"; break
      else echo "$key rq$i $out FAIL try$try"; fi
    done
  done
done < "$1"
