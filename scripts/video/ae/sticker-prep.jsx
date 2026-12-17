// Benefits A/B 스티커 고치기 준비 — 작업용 복사본(…-ae27.aep)을 열어 새 이름 builder-sticker-ae27.aep 로 저장하고 렌더 대기열을 채운다.
//   1) 스티커마다: 그 스티커까지 가는 컴프들을 복제해 그 길만 켠 컴프 → "Lossless with Alpha" mov (스티커가 보이는 시간만)
//   2) 원래 컴프들에서 스티커를 모두 끈 바탕 → empty-<size>.mp4 (plate 와 같은 H.264 설정)
// 스티커 = 소스 이름이 sticker*.png 인 레이어. 중첩 컴프(파노라마 판) 안 스티커도 따라 들어간다 (시간 늘림·리맵 없는 것만).
// 목록: sticker-list.txt 줄마다 "<key>|<work ae27 aep>|<출력 폴더>" — 결과 목록은 <출력 폴더>/stickers/manifest.json
// 열려 있던 프로젝트에 저장 안 한 변경이 있으면 아무것도 하지 않는다. 원본·작업용 aep 는 덮어쓰지 않는다.
(function () {
  var S = $.getenv("MD_AE_DIR") || "/private/tmp/claude-501/s/634280438409/scratchpad/ae/";
  var log = [];
  function q(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
  function isSticker(L) { return L.source && L.source.name && /^sticker\d*\.png$/i.test(L.source.name); }
  try {
    if (app.project && app.project.dirty) throw new Error("OPEN_PROJECT_DIRTY");
    var lf = new File(S + "sticker-list.txt"); lf.encoding = "UTF-8"; lf.open("r");
    var lines = lf.read().split("\n"); lf.close();
    app.beginSuppressDialogs();
    for (var n = 0; n < lines.length; n++) {
      if (!lines[n]) continue;
      var pr = lines[n].split("|"), key = pr[0], out = pr[2];
      app.open(new File(pr[1]));
      var p = app.project, rq = p.renderQueue;
      // 지금 바탕(plate-<size>.mp4)을 만든 대기열 항목 → 사이즈별 맨 위 컴프
      var finals = [];
      for (var i = 1; i <= rq.numItems; i++) {
        var it = rq.item(i), f = it.outputModule(1).file;
        var m = f ? /plate-(\d+x\d+)\.mp4$/.exec(f.name) : null;
        if (m) finals.push({ size: m[1], comp: it.comp });
      }
      while (rq.numItems) rq.item(1).remove();
      new Folder(out + "/stickers").create();
      var man = [];
      for (var k = 0; k < finals.length; k++) {
        var F = finals[k].comp, size = finals[k].size, inst = [];
        // 스티커 찾기 — off: 이 컴프 시각 + off = 맨 위 시각
        (function walk(comp, path, off, lo, hi) {
          for (var j = 1; j <= comp.numLayers; j++) {
            var L = comp.layer(j);
            if (!L.enabled) continue;
            var a = Math.max(lo, L.inPoint + off), b = Math.min(hi, L.outPoint + off);
            if (b - a < 0.02) continue;
            if (isSticker(L)) inst.push({ path: path.concat([j]), a: a, b: b, src: L.source.name, name: L.name, comp: comp.name });
            else if (L.source instanceof CompItem && !L.timeRemapEnabled && Math.abs(L.stretch - 100) < 0.01) walk(L.source, path.concat([j]), off + L.startTime, a, b);
          }
        })(F, [], 0, 0, F.duration);
        for (var s = 0; s < inst.length; s++) {
          var I = inst[s], C = F.duplicate(), top = C;
          C.name = "STK " + size + " " + s;
          for (var d = 0; d < I.path.length; d++) {
            for (var j = 1; j <= C.numLayers; j++) C.layer(j).enabled = (j === I.path[d]);
            if (d < I.path.length - 1) {
              var lay = C.layer(I.path[d]), sub = lay.source.duplicate();
              sub.name = "STK " + size + " " + s + " /" + d;
              lay.replaceSource(sub, false);
              C = sub;
            }
          }
          var item = rq.items.add(top), fps = top.frameRate;
          var a0 = Math.max(0, Math.floor(I.a * fps) / fps), b0 = Math.min(top.duration, Math.ceil(I.b * fps) / fps);
          item.timeSpanStart = a0; item.timeSpanDuration = b0 - a0;
          var om = item.outputModule(1);
          om.applyTemplate("Lossless with Alpha");
          var file = out + "/stickers/" + size + "-" + s + ".mov";
          om.file = new File(file);
          man.push('{"size":' + q(size) + ',"k":' + s + ',"src":' + q(I.src) + ',"name":' + q(I.name) + ',"comp":' + q(I.comp) + ',"a":' + a0.toFixed(4) + ',"b":' + b0.toFixed(4) + ',"fps":' + fps + ',"file":' + q(file) + '}');
        }
        log.push(key + " " + size + " stickers=" + inst.length);
      }
      // 스티커 없는 바탕 — 원래 컴프들(복제본 아님)에서 스티커를 모두 끈다
      for (var i = 1; i <= p.numItems; i++) {
        var c = p.item(i);
        if (!(c instanceof CompItem) || /^STK /.test(c.name)) continue;
        for (var j = 1; j <= c.numLayers; j++) if (isSticker(c.layer(j))) c.layer(j).enabled = false;
      }
      for (var k = 0; k < finals.length; k++) {
        var it = rq.items.add(finals[k].comp);
        it.timeSpanStart = 0; it.timeSpanDuration = finals[k].comp.duration;
        var om = it.outputModule(1);
        om.applyTemplate("H.264 - Match Render Settings - 15 Mbps");
        om.file = new File(out + "/plate/empty-" + finals[k].size + ".mp4");
      }
      var mf = new File(out + "/stickers/manifest.json"); mf.encoding = "UTF-8"; mf.open("w"); mf.write("[\n" + man.join(",\n") + "\n]"); mf.close();
      var dst = new File(new File(pr[1]).parent.fsName + "/builder-sticker-ae27.aep");
      p.save(dst);
      log.push(key + " saved " + dst.fsName + " rq=" + rq.numItems);
    }
    app.newProject();
  } catch (e) { log.push("ERR " + e + " line " + e.line); }
  var g = new File(S + "sticker-prep.log"); g.encoding = "UTF-8"; g.open("w"); g.write(log.join("\n")); g.close();
})();
