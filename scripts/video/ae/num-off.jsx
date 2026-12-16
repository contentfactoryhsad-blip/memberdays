(function () {
  var S = "/private/tmp/claude-501/s/953090049543/scratchpad/ae/";
  var AEP = "/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source/02-Main KV/01-Video/AE/2603-md-main-social-shorts/builder-work-ae27.aep";
  var log = [], userFile = app.project && app.project.file ? app.project.file : null;
  try {
    if (app.project && app.project.dirty) throw new Error("OPEN_PROJECT_DIRTY");
    app.beginSuppressDialogs();
    app.open(new File(AEP));
    var p = app.project, n = 0;
    for (var i = 1; i <= p.numItems; i++) {
      var c = p.item(i); if (!(c instanceof CompItem)) continue;
      for (var j = 1; j <= c.numLayers; j++) { var L = c.layer(j); if (L.source && L.source.name === "rolling-numbers-comp" && L.enabled) { L.enabled = false; n++; log.push(c.name + "::" + L.name); } }
    }
    var rq = p.renderQueue, q = [];
    for (var k = 1; k <= rq.numItems; k++) { var it = rq.item(k); q.push(k + ":" + it.comp.name + ":" + it.render); }
    p.save(new File(AEP));
    log.unshift("ok off=" + n + " rq=" + q.join(","));
    if (userFile) app.open(userFile);
  } catch (e) { log.push("ERR " + e + " line " + e.line); }
  var f = new File(S + "num-off.log"); f.open("w"); f.write(log.join("\n")); f.close();
})();
