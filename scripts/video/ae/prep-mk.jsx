// batch-list.txt 의 작업용 복사본마다: 텍스트 레이어 끄기(UI 예외·매트 제외) → (modify) 컴프 4개 렌더 큐 → builder-work-ae27.aep 로 저장.
// 시작 때 열린 사용자 프로젝트는 끝나고 다시 연다. 저장 안 한 변경이 있으면 아무것도 안 한다.
(function () {
  var S = "/private/tmp/claude-501/s/953090049543/scratchpad/ae/";
  var KEEP_TEXT = /^(10:30|Message|Remind me)$/;      // 전화 UI 글자 — 화면 디자인의 일부
  var KEEP_COMP = /^(ui\d+|rolling-numbers.*)$/;                          // 알림 배너 컴프
  var log = [];
  var userFile = app.project && app.project.file ? app.project.file : null;
  try {
    if (app.project && app.project.dirty) throw new Error("OPEN_PROJECT_DIRTY " + (userFile ? userFile.name : "untitled") + " items=" + app.project.numItems);
    var lf = new File(S + "batch-list.txt"); lf.encoding = "UTF-8"; lf.open("r");
    var lines = lf.read().split("\n"); lf.close();
    app.beginSuppressDialogs();
    for (var n = 0; n < lines.length; n++) {
      if (!lines[n]) continue;
      var parts = lines[n].split("|"), key = parts[0], aep = parts[1];
      try {
        app.open(new File(aep));
        var p = app.project, off = 0, kept = [], targets = [];
        for (var i = 1; i <= p.numItems; i++) {
          var it = p.item(i);
          if (!(it instanceof CompItem)) continue;
          if (it.parentFolder.name === "final" && it.duration > 3) targets.push(it);
          if (KEEP_COMP.test(it.name)) continue;
          for (var j = 1; j <= it.numLayers; j++) {
            var L = it.layer(j);
            if (!(L instanceof TextLayer) || !L.enabled) continue;
            var txt = String(L.property("Source Text").value.text).replace(/^\s+|\s+$/g, "");
            if (KEEP_TEXT.test(txt) || /guide layer/i.test(txt)) continue;
            var isMatte = false; try { isMatte = L.isTrackMatte; } catch (e) {}
            if (isMatte) { kept.push(it.name + "::" + L.name + "(matte)"); continue; }
            L.enabled = false; off++;
          }
        }
        var rq = p.renderQueue;
        for (var k = 1; k <= rq.numItems; k++) { try { rq.item(k).render = false; } catch (e2) {} }
        var outDir = aep.replace(/\/AE\/.*$/, "/plate/");
        new Folder(outDir).create();
        var first = rq.numItems + 1, names = [];
        for (var t = 0; t < targets.length; t++) {
          var c = targets[t];
          var item = rq.items.add(c);
          item.outputModule(1).file = new File(outDir + "plate-" + c.width + "x" + c.height);
          names.push(c.width + "x" + c.height);
        }
        p.save(new File(aep.replace("builder-work.aep", "builder-work-ae27.aep")));
        log.push("ok " + key + " textOff=" + off + " rq=" + first + ".." + rq.numItems + " [" + names.join(",") + "]" + (kept.length ? " kept=" + kept.join(";") : ""));
      } catch (e1) { log.push("ERR " + key + " " + e1 + " line " + e1.line); }
    }
    if (userFile) app.open(userFile);
  } catch (err) { log.push("ERR " + err + " line " + err.line); }
  var lg = new File(S + "prep-batch.log"); lg.open("w"); lg.write(log.join("\n")); lg.close();
})();
