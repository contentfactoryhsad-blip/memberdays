// 앞 레이어(문구보다 위) 만 남긴 복사본 → final 컴프를 알파 포함으로 렌더 큐 → builder-front-ae27.aep 로 저장 (작업용 plate 프로젝트는 그대로)
// 규칙: 문구(텍스트 레이어, 하위 컴프 포함)를 가진 컴프마다, 가장 아래 문구 레이어보다 아래 레이어는 끈다 (트랙 매트는 그대로)
(function () {
  var S = "/private/tmp/claude-501/s/953090049543/scratchpad/ae/";
  var KEEP_TEXT = /^(10:30|Message|Remind me)$/;
  var log = [], userFile = app.project && app.project.file ? app.project.file : null;
  try {
    if (app.project && app.project.dirty) throw new Error("OPEN_PROJECT_DIRTY");
    var lf = new File(S + "front-list.txt"); lf.encoding = "UTF-8"; lf.open("r"); var lines = lf.read().split("\n"); lf.close();
    app.beginSuppressDialogs();
    for (var n = 0; n < lines.length; n++) {
      if (!lines[n]) continue;
      var parts = lines[n].split("|"), key = parts[0], aep = parts[1];
      try {
        app.open(new File(aep));
        var p = app.project, memo = {};
        function isText(L) { if (!(L instanceof TextLayer)) return false; var t = String(L.property("Source Text").value.text).replace(/^\s+|\s+$/g, ""); return !KEEP_TEXT.test(t) && !/guide layer/i.test(t); }
        function hasText(c) {
          if (memo[c.id] !== undefined) return memo[c.id];
          memo[c.id] = false;
          for (var j = 1; j <= c.numLayers; j++) { var L = c.layer(j); if (isText(L) || (L.source instanceof CompItem && hasText(L.source))) { memo[c.id] = true; break; } }
          return memo[c.id];
        }
        var off = 0, finals = [];
        for (var i = 1; i <= p.numItems; i++) {
          var c = p.item(i); if (!(c instanceof CompItem)) continue;
          if ((c.parentFolder.name === "final" || /^membership-benefits-\d/.test(c.name)) && c.duration > 3) finals.push(c);
          if (!hasText(c)) continue;
          var last = 0;
          for (var j = 1; j <= c.numLayers; j++) { var L = c.layer(j); if (isText(L) || (L.source instanceof CompItem && hasText(L.source))) last = j; }
          for (var j = last + 1; j <= c.numLayers; j++) { var L = c.layer(j); var tm = false; try { tm = L.isTrackMatte; } catch (e) {} if (!tm && L.enabled) { try { L.enabled = false; off++; } catch (e2) {} } }
        }
        var rq = p.renderQueue;
        for (var k = 1; k <= rq.numItems; k++) { try { rq.item(k).render = false; } catch (e3) {} }
        var outDir = aep.replace(/\/AE\/.*$/, "/front/"); new Folder(outDir).create();
        var first = rq.numItems + 1, names = [], tmpl = "";
        for (var t = 0; t < finals.length; t++) {
          var it = rq.items.add(finals[t]), om = it.outputModule(1);
          var tl = om.templates, pick = null;
          for (var q = 0; q < tl.length; q++) if (/alpha/i.test(tl[q]) && /high quality|prores 4444|apple prores/i.test(tl[q])) { pick = tl[q]; break; }
          if (!pick) for (var q2 = 0; q2 < tl.length; q2++) if (/alpha/i.test(tl[q2])) { pick = tl[q2]; break; }
          if (pick) { om.applyTemplate(pick); tmpl = pick; }
          var nm = finals[t].name.match(/(\d{3,4})[x×](\d{3,4})$/);
          om.file = new File(outDir + "front-" + (nm ? nm[1] + "x" + nm[2] : finals[t].width + "x" + finals[t].height));
          names.push(nm ? nm[1] + "x" + nm[2] : finals[t].name);
        }
        p.save(new File(aep.replace(/[^\/]*builder-work-ae27\.aep$/, "builder-front-ae27.aep")));
        log.push("ok " + key + " off=" + off + " rq=" + first + ".." + rq.numItems + " [" + names.join(",") + "] tmpl=" + tmpl);
      } catch (e1) { log.push("ERR " + key + " " + e1 + " line " + e1.line); }
    }
    if (userFile) app.open(userFile);
  } catch (err) { log.push("ERR " + err + " line " + err.line); }
  var lg = new File(S + "front-batch.log"); lg.open("w"); lg.write(log.join("\n")); lg.close();
})();
