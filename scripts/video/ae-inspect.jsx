// 복사본 aep 를 열어 컴프·레이어 구조와 텍스트 레이어 정보를 JSON 으로 쓴다 (수정·저장하지 않는다)
var __R = (function () {
  var OUT = "/private/tmp/claude-501/s/953090049543/scratchpad/ae/inspect-ben.json";
  var AEP = "/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source/07-benefits-a/AE/2603-md-social-shorts-01-benefits/benefits-builder-work.aep";
  function q(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n") + '"'; }
  function arr(a) { var r = []; for (var i = 0; i < a.length; i++) r.push(typeof a[i] === "number" ? Math.round(a[i] * 1000) / 1000 : a[i]); return "[" + r.join(",") + "]"; }
  var out = [];
  try {
    // 사용자가 열어 둔 프로젝트에 저장 안 한 변경이 있으면 건드리지 않고 멈춘다
    if (app.project && app.project.dirty && !(!app.project.file && app.project.numItems === 0)) throw new Error("OPEN_PROJECT_DIRTY items=" + app.project.numItems + " " + (app.project.file ? app.project.file.name : "untitled"));
    app.beginSuppressDialogs();
    app.open(new File(AEP));
    var p = app.project;
    for (var i = 1; i <= p.numItems; i++) {
      var it = p.item(i);
      if (!(it instanceof CompItem)) continue;
      var layers = [];
      for (var j = 1; j <= it.numLayers; j++) {
        var L = it.layer(j);
        var o = '{"i":' + j + ',"name":' + q(L.name) + ',"enabled":' + L.enabled + ',"in":' + L.inPoint + ',"out":' + L.outPoint + ',"start":' + L.startTime + ',"stretch":' + L.stretch;
        if (L.source) o += ',"source":' + q(L.source.name) + ',"sourceIsComp":' + (L.source instanceof CompItem);
        if (L instanceof TextLayer) {
          var mid = (L.inPoint + L.outPoint) / 2;
          var td = L.property("Source Text").valueAtTime(mid, false);
          var r = L.sourceRectAtTime(mid, false);
          o += ',"text":' + q(td.text) + ',"font":' + q(td.font) + ',"fontSize":' + td.fontSize + ',"fill":' + (td.applyFill ? arr(td.fillColor) : "null") + ',"just":' + td.justification + ',"tracking":' + td.tracking + ',"leading":' + (td.autoLeading ? -1 : td.leading);
          o += ',"pos":' + arr(L.property("Transform").property("Position").valueAtTime(mid, false)) + ',"anchor":' + arr(L.property("Transform").property("Anchor Point").valueAtTime(mid, false)) + ',"scale":' + arr(L.property("Transform").property("Scale").valueAtTime(mid, false));
          o += ',"rect":' + arr([r.left, r.top, r.width, r.height]) + ',"parent":' + (L.parent ? q(L.parent.name) : "null") + ',"effects":' + L.property("Effects").numProperties;
          try { var tl = L.sourcePointToComp([r.left + r.width / 2, r.top + r.height / 2]); o += ',"centerComp":' + arr(tl); } catch (e) {}
        }
        o += "}";
        layers.push(o);
      }
      out.push('{"id":' + it.id + ',"name":' + q(it.name) + ',"w":' + it.width + ',"h":' + it.height + ',"dur":' + it.duration + ',"fps":' + it.frameRate + ',"folder":' + q(it.parentFolder.name) + ',"layers":[' + layers.join(",") + "]}");
    }
    var rq = [];
    for (var k = 1; k <= p.renderQueue.numItems; k++) rq.push(q(p.renderQueue.item(k).comp.name));
    var f = new File(OUT); f.encoding = "UTF-8"; f.open("w"); f.write('{"comps":[' + out.join(",\n") + '],"renderQueue":[' + rq.join(",") + "]}"); f.close();
  } catch (err) {
    var f2 = new File(OUT + ".err"); f2.open("w"); f2.write(String(err) + " line " + err.line); f2.close();
  }
})();
__R;
