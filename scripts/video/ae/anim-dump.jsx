// 열린 프로젝트를 건드리지 않고 Main KV 작업용 복사본을 열어, (modify) 컴프의 문구·매트·널 레이어의 키프레임/효과를 덤프한다. 저장 안 함.
(function () {
  var S = "/private/tmp/claude-501/s/953090049543/scratchpad/ae/";
  var AEP = "/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source/02-Main KV/01-Video/AE/2603-md-main-social-shorts/builder-work-ae27.aep";
  var out = [], log = [];
  var userFile = app.project && app.project.file ? app.project.file : null;
  function q(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]/g, "\\n") + '"'; }
  function val(v) { if (v instanceof Array) { var r = []; for (var i = 0; i < v.length; i++) r.push(Math.round(v[i] * 1000) / 1000); return "[" + r.join(",") + "]"; } if (typeof v === "number") return Math.round(v * 1000) / 1000; if (v && v.vertices) return '{"shape":' + val([].concat.apply([], v.vertices)) + "}"; if (v && v.text !== undefined) return q(v.text); return q(String(v)); }
  function walk(g, path, acc) {
    for (var i = 1; i <= g.numProperties; i++) {
      var p = g.property(i); if (!p) continue;
      var nm = path + "/" + p.matchName + (p.name !== p.matchName ? "(" + p.name + ")" : "");
      if (p.propertyType === PropertyType.PROPERTY) {
        var ks = [];
        try { if (p.numKeys > 0) for (var k = 1; k <= p.numKeys; k++) ks.push("[" + Math.round(p.keyTime(k) * 1000) / 1000 + "," + val(p.keyValue(k)) + "]"); } catch (e) {}
        var ex = ""; try { if (p.expressionEnabled && p.expression) ex = p.expression; } catch (e) {}
        if (ks.length || ex) acc.push("{" + '"p":' + q(nm) + ',"k":[' + ks.join(",") + "]" + (ex ? ',"ex":' + q(ex) : "") + "}");
      } else walk(p, nm, acc);
    }
  }
  try {
    if (app.project && app.project.dirty) throw new Error("OPEN_PROJECT_DIRTY");
    app.beginSuppressDialogs();
    app.open(new File(AEP));
    var p = app.project;
    for (var i = 1; i <= p.numItems; i++) {
      var c = p.item(i);
      if (!(c instanceof CompItem)) continue;
      if (!/\(modify\)/.test(c.name) && !/^rolling-numbers/.test(c.name)) continue;
      for (var j = 1; j <= c.numLayers; j++) {
        var L = c.layer(j);
        var isT = L instanceof TextLayer, nm = L.name;
        var keep = isT || /mask|null/i.test(nm) || /^rolling/.test(c.name);
        if (!keep) continue;
        var acc = []; walk(L, "", acc);
        var tm = ""; try { tm = L.hasTrackMatte ? (',"matteType":' + L.trackMatteType + (L.trackMatteLayer ? ',"matte":' + q(L.trackMatteLayer.name) + ',"matteIdx":' + L.trackMatteLayer.index : "")) : ""; } catch (e) {}
        out.push("{" + '"comp":' + q(c.name) + ',"i":' + j + ',"name":' + q(nm) + ',"text":' + isT + ',"enabled":' + L.enabled + ',"in":' + L.inPoint + ',"out":' + L.outPoint + ',"start":' + L.startTime + ',"parent":' + (L.parent ? L.parent.index : 0) + ',"isMatte":' + L.isTrackMatte + tm + ',"props":[' + acc.join(",") + "]}");
      }
    }
    log.push("ok " + out.length);
    if (userFile) app.open(userFile);
  } catch (err) { log.push("ERR " + err + " line " + err.line); }
  var f = new File(S + "anim-mainkv.json"); f.encoding = "UTF-8"; f.open("w"); f.write("[" + out.join(",\n") + "]"); f.close();
  var lg = new File(S + "anim-dump.log"); lg.open("w"); lg.write(log.join("\n")); lg.close();
})();
