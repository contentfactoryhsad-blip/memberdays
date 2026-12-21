// 로고 바꾸기 준비 — Join Member (로고가 opening.mp4 영상 안에 그려져 있다: 빨간 단색 바탕 + 흰 로고)
// 작업 복사본 joinmember-builder-work-ae27.aep 를 열어 opening.mp4 를 같은 색 단색 영상(logo/opening-red.mp4)으로 바꾸고,
// opening 이 쓰이는 구간(처음 0~2.8초, 끝 10.88~12.81초)만 렌더 → <영상 폴더>/plate/nologo-<size>-<k>.mov (무손실)
// 로고 자체는 렌더하지 않는다 — logo.py 가 원래 plate 와 이 바탕의 차이(하얗게 된 만큼)로 로고를 뽑는다 (다른 장면이 덮는 전환까지 그대로)
// 새 이름 logo-work-ae27.aep 로 저장. 원본·작업 파일은 그대로. 저장 안 한 다른 프로젝트가 열려 있으면 아무것도 안 한다.
//
// 사용: opening-red.mov 를 먼저 만들고 (scripts/video/logo.py 설명 참고), $.evalFile 로 실행 (한글 주석 때문에 DoScriptFile 로 바로 부르면 안 돈다)
//   → aerender -project <logo-work-ae27.aep> -rqindex N -sound ON -mfr OFF 100
(function () {
  var DIR = "/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source/03-Shorts/05-joinmember";
  var AEP = DIR + "/AE/2603-md-social-shorts-joinmember/joinmember-builder-work-ae27.aep";
  var LOG = $.getenv("LOGO_LOG") || "/private/tmp/logo-prep-join.log";
  var log = [];
  try {
    var cur = app.project && app.project.file ? app.project.file.fsName : "";
    if (app.project && app.project.dirty && cur != new File(AEP).fsName) throw new Error("OPEN_PROJECT_DIRTY");
    app.beginSuppressDialogs();
    app.open(new File(AEP));
    var p = app.project, rq = p.renderQueue, finals = [], opening = null;
    for (var i = 1; i <= p.numItems; i++) { var it = p.item(i); if (it.typeName != "Composition" && String(it.name) == "opening.mp4") opening = it; }
    if (!opening) throw new Error("NO opening.mp4");
    for (var i = 1; i <= rq.numItems; i++) { var r = rq.item(i), f = r.outputModule(1).file, m = f ? /plate-(\d+x\d+)\.mp4$/.exec(decodeURI(f.name)) : null; if (m) finals.push({ size: m[1], comp: r.comp, s: r.timeSpanStart, d: r.timeSpanDuration }); }
    while (rq.numItems) rq.item(1).remove();
    // opening 이 쓰이는 구간 — 최종 컴프 안의 (modify) 컴프에서 opening 레이어 시간
    var man = [];
    for (var k = 0; k < finals.length; k++) {
      var F = finals[k].comp, size = finals[k].size, spans = [];
      (function walk(comp, o) {
        for (var j = 1; j <= comp.numLayers; j++) {
          var L = comp.layer(j), src = null; try { src = L.source; } catch (e) {}
          if (!src || !L.enabled) continue;
          if (src === opening) spans.push([L.inPoint + o, L.outPoint + o]);
          else if (src.typeName == "Composition" && !L.timeRemapEnabled && Math.abs(L.stretch - 100) < 0.01) walk(src, o + L.startTime);
        }
      })(F, 0);
      spans.sort(function (x, y) { return x[0] - y[0]; });
      var fps = F.frameRate, end = finals[k].s + finals[k].d;
      for (var q = 0; q < spans.length; q++) {
        var a = Math.max(finals[k].s, Math.floor(spans[q][0] * fps) / fps), b = Math.min(end, Math.ceil(spans[q][1] * fps) / fps);
        var r = rq.items.add(F); r.timeSpanStart = a; r.timeSpanDuration = b - a;
        var om = r.outputModule(1); om.applyTemplate("Lossless"); om.file = new File(DIR + "/plate/nologo-" + size + "-" + q + ".mov");
        man.push('{"size":"' + size + '","k":' + q + ',"a":' + a.toFixed(4) + ',"b":' + b.toFixed(4) + ',"fps":' + fps + '}');
        log.push(size + " " + q + " " + a.toFixed(2) + "-" + b.toFixed(2));
      }
    }
    opening.replace(new File(DIR + "/logo/opening-red.mp4"));
    var mf = new File(DIR + "/logo/manifest.json"); mf.encoding = "UTF-8"; mf.open("w"); mf.write("[\n" + man.join(",\n") + "\n]"); mf.close();
    var dst = new File(new File(AEP).parent.fsName + "/logo-work-ae27.aep"); p.save(dst);
    log.push("saved " + dst.fsName + " rq=" + rq.numItems);
    p.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    app.newProject();
  } catch (e) { log.push("ERR " + e + " line " + e.line); }
  app.endSuppressDialogs(false);
  var g = new File(LOG); g.encoding = "UTF-8"; g.open("w"); g.write(log.join("\n")); g.close();
})();
