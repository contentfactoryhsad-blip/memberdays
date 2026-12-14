// 목록(batch-list.txt: "<폴더>|<aep 경로>")의 작업용 복사본을 차례로 열어 구조를 insp-<폴더>.json 으로 쓴다 (수정·저장 안 함).
// 시작 때 열려 있던 사용자 프로젝트는 끝나고 다시 연다. 저장 안 한 변경이 있으면 아무것도 하지 않는다.
(function () {
  var S = "/private/tmp/claude-501/s/953090049543/scratchpad/ae/";
  function q(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n") + '"'; }
  function arr(a) { var r = []; for (var i = 0; i < a.length; i++) r.push(typeof a[i] === "number" ? Math.round(a[i] * 1000) / 1000 : a[i]); return "[" + r.join(",") + "]"; }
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
        var p = app.project, out = [];
        for (var i = 1; i <= p.numItems; i++) {
          var it = p.item(i);
          if (!(it instanceof CompItem)) continue;
          var layers = [];
          for (var j = 1; j <= it.numLayers; j++) {
            var L = it.layer(j);
            var o = '{"i":' + j + ',"name":' + q(L.name) + ',"enabled":' + L.enabled + ',"in":' + L.inPoint + ',"out":' + L.outPoint + ',"start":' + L.startTime;
            if (L.source) o += ',"source":' + q(L.source.name) + ',"sourceIsComp":' + (L.source instanceof CompItem);
            if (L instanceof TextLayer) {
              var mid = (L.inPoint + L.outPoint) / 2;
              var td = L.property("Source Text").valueAtTime(mid, false);
              o += ',"text":' + q(td.text) + ',"font":' + q(td.font) + ',"fontSize":' + td.fontSize + ',"fill":' + (td.applyFill ? arr(td.fillColor) : "null") + ',"just":' + td.justification;
              o += ',"pos":' + arr(L.property("Transform").property("Position").valueAtTime(mid, false)) + ',"scale":' + arr(L.property("Transform").property("Scale").valueAtTime(mid, false));
              o += ',"parent":' + (L.parent ? q(L.parent.name) : "null") + ',"effects":' + L.property("Effects").numProperties;
            }
            layers.push(o + "}");
          }
          out.push('{"id":' + it.id + ',"name":' + q(it.name) + ',"w":' + it.width + ',"h":' + it.height + ',"dur":' + it.duration + ',"fps":' + it.frameRate + ',"folder":' + q(it.parentFolder.name) + ',"layers":[' + layers.join(",") + "]}");
        }
        var f = new File(S + "insp-" + key + ".json"); f.encoding = "UTF-8"; f.open("w"); f.write('{"comps":[' + out.join(",\n") + "]}"); f.close();
        log.push("ok " + key);
      } catch (e1) { log.push("ERR " + key + " " + e1); }
    }
    if (userFile) app.open(userFile);
  } catch (err) { log.push("ERR " + err + " line " + err.line); }
  var lg = new File(S + "inspect-batch.log"); lg.open("w"); lg.write(log.join("\n")); lg.close();
})();
