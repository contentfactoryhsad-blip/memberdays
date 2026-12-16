// 목록의 작업용 복사본마다: 1080x1920 쪽 문구 레이어의 효과·애니메이터·키프레임 요약 → fx-<key>.txt (저장 안 함)
(function () {
  var S = "/private/tmp/claude-501/s/953090049543/scratchpad/ae/";
  var log = [], userFile = app.project && app.project.file ? app.project.file : null;
  function keyed(g, path, acc) {
    for (var i = 1; i <= g.numProperties; i++) {
      var p = g.property(i); if (!p) continue;
      if (p.propertyType === PropertyType.PROPERTY) {
        var k = 0; try { k = p.numKeys; } catch (e) {}
        if (k > 0) { var a = []; for (var j = 1; j <= k; j++) { var v = p.keyValue(j); a.push(Math.round(p.keyTime(j) * 100) / 100 + "=" + (v instanceof Array ? "[" + v.slice(0, 2).join(",") + "]" : (typeof v === "number" ? Math.round(v * 10) / 10 : "*"))); } acc.push(path + "/" + p.name + " {" + a.join(" ") + "}"); }
      } else keyed(p, path + "/" + p.name, acc);
    }
  }
  try {
    if (app.project && app.project.dirty) throw new Error("OPEN_PROJECT_DIRTY");
    var lf = new File(S + "fx-list.txt"); lf.encoding = "UTF-8"; lf.open("r"); var lines = lf.read().split("\n"); lf.close();
    app.beginSuppressDialogs();
    for (var n = 0; n < lines.length; n++) {
      if (!lines[n]) continue;
      var parts = lines[n].split("|"), key = parts[0], out = [];
      try {
        app.open(new File(parts[1]));
        var p = app.project;
        for (var i = 1; i <= p.numItems; i++) {
          var c = p.item(i); if (!(c instanceof CompItem)) continue;
          if (!(/1080[x×-]1920/.test(c.name) || (c.width == 1080 && c.height == 1920))) continue;
          for (var j = 1; j <= c.numLayers; j++) {
            var L = c.layer(j); if (!(L instanceof TextLayer)) continue;
            var txt = String(L.property("Source Text").value.text).replace(/[\r\n]+/g, " / ");
            var fx = [], ef = L.property("ADBE Effect Parade");
            for (var e = 1; e <= ef.numProperties; e++) fx.push(ef.property(e).name);
            var an = [], ta = L.property("ADBE Text Properties").property("ADBE Text Animators");
            for (var a = 1; a <= ta.numProperties; a++) an.push(ta.property(a).name);
            var acc = []; keyed(L.property("ADBE Transform Group"), "T", acc);
            for (var e2 = 1; e2 <= ef.numProperties; e2++) keyed(ef.property(e2), "fx:" + ef.property(e2).name, acc);
            keyed(ta, "anim", acc);
            var mt = ""; try { if (L.hasTrackMatte) mt = " matte=" + (L.trackMatteLayer ? L.trackMatteLayer.name : L.trackMatteType); } catch (e3) {}
            var par = L.parent ? " parent=" + L.parent.name : "";
            out.push(c.name + " | " + L.name + " | \"" + txt + "\" | " + Math.round(L.inPoint * 100) / 100 + "-" + Math.round(L.outPoint * 100) / 100 + mt + par + "\n   fx=[" + fx.join(", ") + "] animators=[" + an.join(", ") + "]\n   " + acc.join("\n   "));
          }
        }
        log.push("ok " + key + " " + out.length);
      } catch (e1) { log.push("ERR " + key + " " + e1); }
      var f = new File(S + "fx-" + key + ".txt"); f.encoding = "UTF-8"; f.open("w"); f.write(out.join("\n")); f.close();
    }
    if (userFile) app.open(userFile);
  } catch (err) { log.push("ERR " + err + " line " + err.line); }
  var lg = new File(S + "fx-batch.log"); lg.open("w"); lg.write(log.join("\n")); lg.close();
})();
