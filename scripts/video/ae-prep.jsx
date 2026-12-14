// 작업용 복사본: 본편·two 컴프의 텍스트 레이어만 끄고, 사이즈별 렌더 큐를 만들어 저장한다. 끝나면 사용자 프로젝트를 다시 연다.
(function () {
  var S = "/private/tmp/claude-501/s/953090049543/scratchpad/ae/";
  var AEP = "/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source/07-benefits-a/AE/2603-md-social-shorts-01-benefits/benefits-builder-work.aep";
  var OUTDIR = "/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source/07-benefits-a/plate/";
  var USER = "/Users/jungjun.park/Desktop/AE2027-untitled-20261214-2.aep";
  var log = [];
  try {
    if (app.project && app.project.dirty && app.project.file && app.project.file.fsName.indexOf("benefits-builder-work") < 0) throw new Error("OPEN_PROJECT_DIRTY " + app.project.file.name);
    app.beginSuppressDialogs();
    app.open(new File(AEP));
    var p = app.project;
    new Folder(OUTDIR).create();
    var renders = {};
    for (var i = 1; i <= p.numItems; i++) {
      var it = p.item(i);
      if (!(it instanceof CompItem)) continue;
      if (/\(modify\)\s*$/.test(it.name)) {
        for (var j = 1; j <= it.numLayers; j++) {
          var L = it.layer(j);
          if (L instanceof TextLayer && L.enabled) { L.enabled = false; log.push("off " + it.name + " :: " + L.name); }
        }
      }
      if (it.parentFolder.name === "render" && /^membership-benefits-/.test(it.name)) renders[it.name] = it;
    }
    var rq = p.renderQueue;
    for (var k = 1; k <= rq.numItems; k++) { try { rq.item(k).render = false; } catch (e) {} }
    var om0 = null, tpl = "", list = [];
    for (var name in renders) {
      var item = rq.items.add(renders[name]);
      var om = item.outputModule(1);
      if (!om0) {
        list = om.templates;
        for (var t = 0; t < list.length; t++) if (/ProRes 422 HQ/i.test(list[t])) { tpl = list[t]; break; }
        if (!tpl) for (t = 0; t < list.length; t++) if (/ProRes/i.test(list[t])) { tpl = list[t]; break; }
        om0 = om;
      }
      if (tpl) om.applyTemplate(tpl);
      var size = name.replace("membership-benefits-", "").replace("×", "x");
      om.file = new File(OUTDIR + "plate-" + size);
      log.push("rq " + rq.numItems + " " + name + " -> " + om.file.fsName);
    }
    log.push("template=" + tpl);
    log.push("templates=" + list.join(" | "));
    p.save(new File(AEP.replace("benefits-builder-work.aep", "benefits-builder-work-ae27.aep")));
    log.push("saved=" + (p.file ? p.file.fsName : "none") + " dirty=" + p.dirty);
    app.open(new File(USER));
  } catch (err) {
    log.push("ERR " + err + " line " + err.line);
  }
  var f = new File(S + "prep.log"); f.encoding = "UTF-8"; f.open("w"); f.write(log.join("\n")); f.close();
})();
