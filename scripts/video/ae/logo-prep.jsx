// 로고 바꾸기 준비 (Shorts — 최종 컴프 안의 memberdays-logo*.png 레이어, 흰색 Fill)
// 작업 복사본 builder-work-ae27.aep 를 열어 새 이름 logo-work-ae27.aep 로 저장, 렌더 대기열을 이것만으로:
//  1) 로고 레이어 하나만 켠 투명 영상  <영상 폴더>/logo/<size>-<k>.mov   (k = 나오는 순서 — 첫 로고 0, 끝 로고 1 …)
//  2) 로고 레이어를 모두 끈 바탕 — 로고가 나오는 구간만  <영상 폴더>/plate/nologo-<size>-<k>.mov (무손실)
//     구간 밖은 기존 plate-<size>.mp4 와 같으니 logo.py 가 plate 에 끼워 넣어 empty-<size>.mp4 를 만든다 (전체를 렌더하면 하나에 10분 넘게 걸렸다)
//  3) <영상 폴더>/logo/manifest.json  [{ size, k, a, b, fps }]
// 최종 컴프는 대기열에서 plate-<size>.mp4 로 나가는 것. 제품 카드(card-*) 안의 작은 로고는 건드리지 않는다.
// 원본 .aep·builder-work-ae27.aep 는 그대로 (새 이름으로만 저장). 저장 안 한 프로젝트가 열려 있으면 아무것도 안 한다.
//
// 사용: 작업 목록 파일(줄마다 영상 폴더 절대경로)과 로그 파일 경로를 아래 JOBS·LOG 에 넣고
//   osascript -e 'tell application "Adobe After Effects 2027" to DoScriptFile "<이 파일>"'
// → aerender -project <logo-work-ae27.aep> -rqindex N -sound ON -mfr OFF 100
(function () {
  var JOBS = $.getenv("LOGO_JOBS") || "/private/tmp/logo-jobs.txt";
  var LOG = $.getenv("LOGO_LOG") || "/private/tmp/logo-prep.log";
  var LOGO_RE = new RegExp($.getenv("LOGO_RE") || "^memberdays-logo(-\\d+)?\\.png$", "i"); // Main KV: 로고 움직임 영상 logo-ending*.mov 도
  // Promotion: 제품 없는 바탕(builder-empty-ae27.aep)에서도 로고를 빼야 해서 — 프로젝트·최종 출력 이름·할 일을 바꿀 수 있다
  var AEP_NAME = $.getenv("LOGO_AEP") || "builder-work-ae27.aep";
  var FINAL_RE = new RegExp($.getenv("LOGO_FINAL") || "plate-(\\d+x\\d+)\\.mp4$");
  var NO_LOGOS = $.getenv("LOGO_NO_LOGOS") == "1";   // 로고 투명 영상은 만들지 않는다 (바탕만)
  var NO_BASE = $.getenv("LOGO_NO_BASE") == "1";     // 바탕 구간은 만들지 않는다 (로고만)
  var SEG = $.getenv("LOGO_SEG") || "nologo";        // 바탕 구간 파일 이름 앞부분
  var SAVE = $.getenv("LOGO_SAVE") || "logo-work-ae27.aep";
  var DEEP = $.getenv("LOGO_DEEP") == "1"; // 시간을 늘이거나 바꾼 프리컴프 안도 찾는다 (Countdown)
  var log = [];
  function isLogo(L) { return L.enabled && L.source instanceof FootageItem && LOGO_RE.test(L.source.name); }
  function aepIn(dir) { var fs = new Folder(dir + "/AE").getFiles(); for (var i = 0; i < fs.length; i++) if (fs[i] instanceof Folder) { var f = new File(fs[i].fsName + "/" + AEP_NAME); if (f.exists) return f; } return null; }
  try {
    if (app.project && app.project.dirty) throw new Error("OPEN_PROJECT_DIRTY");
    var userFile = app.project && app.project.file ? app.project.file : null;
    var jf = new File(JOBS); jf.encoding = "UTF-8"; jf.open("r"); var dirs = jf.read().split(/\r?\n/); jf.close();
    app.beginSuppressDialogs();
    for (var di = 0; di < dirs.length; di++) {
      var OUT = dirs[di]; if (!OUT) continue;
      var AEP = aepIn(OUT); if (!AEP) { log.push("NO AEP " + OUT); continue; }
      app.open(AEP);
      var p = app.project, rq = p.renderQueue, finals = [];
      for (var i = 1; i <= rq.numItems; i++) { var it = rq.item(i), f = it.outputModule(1).file, m = f ? FINAL_RE.exec(decodeURI(f.name)) : null; if (m) finals.push({ size: m[1], comp: it.comp, s: it.timeSpanStart, d: it.timeSpanDuration }); }
      while (rq.numItems) rq.item(1).remove();
      new Folder(OUT + "/logo").create();
      var man = [], offs = [], segs = [];
      for (var k = 0; k < finals.length; k++) {
        var F = finals[k].comp, size = finals[k].size, found = [];
        // o, sc: 이 컴프의 시각 u → 최종 컴프 시각 o + u·sc. sc = null 이면 시간을 바꾼(time remap) 프리컴프 — 그 레이어가 보이는 구간 [lo, hi] 전체로 본다
        (function walk(comp, pth, o, sc, lo, hi) {
          for (var j = 1; j <= comp.numLayers; j++) {
            var L = comp.layer(j), a = sc == null ? lo : Math.max(lo, o + L.inPoint * sc), b = sc == null ? hi : Math.min(hi, o + L.outPoint * sc);
            if (b - a < 0.02) continue;
            if (isLogo(L)) { found.push({ path: pth.concat([j]), paths: [pth.concat([j])], a: a, b: b, comp: comp, idx: j }); continue; }
            if (!(L.enabled && L.source instanceof CompItem && !/^card/i.test(L.source.name))) continue;
            var plain = !L.timeRemapEnabled && Math.abs(L.stretch - 100) < 0.01;
            if (plain) walk(L.source, pth.concat([j]), o + L.startTime * (sc == null ? 1 : sc), sc == null ? null : sc, a, b);
            else if (DEEP) walk(L.source, pth.concat([j]), sc == null || L.timeRemapEnabled ? 0 : o + L.startTime * sc, sc == null || L.timeRemapEnabled ? null : sc * L.stretch / 100, a, b);
          }
        })(F, [], 0, 1, finals[k].s, finals[k].s + finals[k].d);
        found.sort(function (x, y) { return x.a - y.a; });
        // 같은 로고 레이어가 프리컴프 여러 개로 이어 나오면(Countdown B — 같은 프리컴프를 0–4·4–8·8–8.25 초에 세 번) 로고 하나로
        for (var q = found.length - 1; q > 0; q--) {
          var P0 = found[q - 1], P1 = found[q];
          if (P0.comp === P1.comp && P0.idx === P1.idx && P1.a - P0.b < 0.1 && P0.path.length === P1.path.length) { P0.paths = P0.paths.concat(P1.paths); P0.b = Math.max(P0.b, P1.b); found.splice(q, 1); }
        }
        log.push(OUT.split("/").pop() + " " + size + " final=" + F.name + " logos=" + found.length);
        for (var q = 0; q < found.length; q++) {
          var I = found[q], C = F.duplicate(), top = C, level = [C]; C.name = "LOGO " + size + " " + q;
          for (var d = 0; d < I.path.length; d++) {
            var keep = {}; for (var pi = 0; pi < I.paths.length; pi++) keep[I.paths[pi][d]] = true;
            for (var li = 0; li < level.length; li++) { var LC = level[li];
              for (var j = 1; j <= LC.numLayers; j++) if (!keep[j] && LC.layer(j).enabled && !(LC.layer(j) instanceof CameraLayer) && !(LC.layer(j) instanceof LightLayer)) LC.layer(j).enabled = false; } // 카메라는 켜 둔다 (Main KV 첫 로고는 카메라가 다가가며 확대)
            if (d == I.path.length - 1) break;
            var subs = {}, next = [];
            for (var li = 0; li < level.length; li++) for (var j in keep) { var lay = level[li].layer(Number(j)), src = lay.source;
              if (!subs[src.id]) { subs[src.id] = src.duplicate(); subs[src.id].name = "LOGO " + size + " " + q + " /" + d; next.push(subs[src.id]); }
              lay.replaceSource(subs[src.id], false); }
            level = next;
          }
          var fps = top.frameRate, a = Math.floor(I.a * fps) / fps, b = Math.ceil(I.b * fps) / fps;
          if (!NO_LOGOS) {
            var r = rq.items.add(top); r.timeSpanStart = a; r.timeSpanDuration = b - a;
            var om = r.outputModule(1); om.applyTemplate("Lossless with Alpha"); om.file = new File(OUT + "/logo/" + size + "-" + q + ".mov");
          }
          man.push('{"size":"' + size + '","k":' + q + ',"a":' + a.toFixed(4) + ',"b":' + b.toFixed(4) + ',"fps":' + fps + '}');
          log.push("  logo " + q + " " + I.comp.name + " #" + I.idx + " " + a.toFixed(2) + "-" + b.toFixed(2));
          offs.push(I); segs.push({ comp: F, size: size, q: q, a: a, b: b });
        }
      }
      // 바탕 — 원래 컴프에서 로고 끄기 (복사본 만든 뒤라 복사본은 그대로)
      for (var i = 0; i < offs.length; i++) offs[i].comp.layer(offs[i].idx).enabled = false;
      for (var k = 0; k < (NO_BASE ? 0 : segs.length); k++) {
        var G = segs[k], r = rq.items.add(G.comp); r.timeSpanStart = G.a; r.timeSpanDuration = G.b - G.a;
        var om = r.outputModule(1); om.applyTemplate("Lossless"); om.file = new File(OUT + "/plate/" + SEG + "-" + G.size + "-" + G.q + ".mov");
      }
      if (!NO_LOGOS) { var mf = new File(OUT + "/logo/manifest.json"); mf.encoding = "UTF-8"; mf.open("w"); mf.write("[\n" + man.join(",\n") + "\n]"); mf.close(); }
      var dst = new File(AEP.parent.fsName + "/" + SAVE); p.save(dst);
      log.push("  saved " + dst.fsName + " rq=" + rq.numItems);
      app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    }
    app.newProject(); if (userFile) try { app.open(userFile); } catch (e) {}
  } catch (e) { log.push("ERR " + e + " line " + e.line); }
  app.endSuppressDialogs(false);
  var g = new File(LOG); g.encoding = "UTF-8"; g.open("w"); g.write(log.join("\n")); g.close();
})();
