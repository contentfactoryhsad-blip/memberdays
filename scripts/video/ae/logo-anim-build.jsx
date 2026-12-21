// Build country-logo letter-rise animations in a NEW project (originals untouched).
// Motion is copied from the Pre KV logo master (builder-work copy): per-letter
// Y rise keys + eases, Trim Paths timing, stagger,
// motion blur, write-on along each letter's centre line (Trim Paths matte). Input: source/_logo-anim/manifest.json + piece PNGs.
// Output: source/_logo-anim/logo-anim-ae27.aep with one queued render per logo.
(function () {
  var ROOT = "/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays/source";
  var DIR = ROOT + "/_logo-anim";
  var LOG = new File(DIR + "/build.log");
  function P(x) { LOG.open("a"); LOG.writeln(x); LOG.close(); }
  function findProp(g, mn) {
    for (var i = 1; i <= g.numProperties; i++) {
      var p = g.property(i);
      if (p.matchName == mn) return p;
      if (p.propertyType != PropertyType.PROPERTY) { var r = findProp(p, mn); if (r) return r; }
    }
    return null;
  }
  function readKeys(pr) {
    var r = [];
    for (var k = 1; k <= pr.numKeys; k++) {
      var ie = pr.keyInTemporalEase(k)[0], oe = pr.keyOutTemporalEase(k)[0];
      r.push({ t: pr.keyTime(k), v: pr.keyValue(k), is: ie.speed, ii: ie.influence, os: oe.speed, oi: oe.influence });
    }
    return r;
  }
  function applyKeys(pr, keys, t0, base, scale) {
    for (var k = 0; k < keys.length; k++) pr.setValueAtTime(t0 + keys[k].t - keys[0].t, base + keys[k].v * scale);
    for (var k = 0; k < keys.length; k++) {
      pr.setTemporalEaseAtKey(k + 1, [new KeyframeEase(keys[k].is * scale, Math.max(0.1, keys[k].ii))],
                                     [new KeyframeEase(keys[k].os * scale, Math.max(0.1, keys[k].oi))]);
    }
  }
  try {
    app.beginSuppressDialogs();
    // 1) read motion from the Pre KV master (copy project, never saved)
    app.open(new File(ROOT + "/01-Pre KV/01-Video/AE/2603-md-social-shorts-pre/builder-work-ae27.aep"));
    var p = app.project, M = null;
    for (var i = 1; i <= p.numItems; i++) { var c = p.item(i); if (c.typeName == "Composition" && c.name == "Master-1080-1920") M = c; }
    var L = null; for (var j = 1; j <= M.numLayers; j++) if (M.layer(j).name == "L") L = M.layer(j);
    var yk = readKeys(L.transform.yPosition);
    var trim = null, C = L.source;
    for (var q = 1; q <= C.numLayers; q++) { var t = findProp(C.layer(q), "ADBE Vector Trim End"); if (t && t.numKeys) trim = t; }
    var tk = readKeys(trim);
    var FPS = M.frameRate, SA = M.shutterAngle, SP = M.shutterPhase;
    P("fps " + FPS + " shutter " + SA + "/" + SP + " inPoint " + L.inPoint);
    for (var k = 0; k < yk.length; k++) P(" y " + yk[k].t.toFixed(3) + " " + yk[k].v + " in " + yk[k].is + "@" + yk[k].ii + " out " + yk[k].os + "@" + yk[k].oi);
    for (var k = 0; k < tk.length; k++) P(" trim " + tk[k].t.toFixed(3) + " " + tk[k].v + " in " + tk[k].is + "@" + tk[k].ii + " out " + tk[k].os + "@" + tk[k].oi);
    var yOff = yk[0].t - L.inPoint;          // rise keys start relative to the letter's in-point
    var tOff = L.startTime;                  // trim runs in precomp time
    p.close(CloseOptions.DO_NOT_SAVE_CHANGES);

    // 2) build the new project
    app.newProject();
    p = app.project;
    var mf = new File(DIR + "/manifest.json"); mf.open("r"); var man = eval("(" + mf.read() + ")"); mf.close();
    var codes = ["hu-1", "hu-2", "th-1", "th-2"];
    var dur = 0;
    for (var ci = 0; ci < codes.length; ci++) {
      var code = codes[ci], m = man[code];
      var padX = 24, padB = 24;
      var W = m.w + 2 * padX, H = m.h + m.pad + padB;
      var maxDelay = 0; for (var k = 0; k < m.pieces.length; k++) maxDelay = Math.max(maxDelay, m.pieces[k].delay);
      dur = maxDelay + Math.max(yk[yk.length - 1].t - yk[0].t, tk[tk.length - 1].t) + 0.2;
      var comp = p.items.addComp("anim-" + code, W, H, 1, dur, FPS);
      comp.motionBlur = true; comp.shutterAngle = SA; comp.shutterPhase = SP;
      for (var k = 0; k < m.pieces.length; k++) {
        var pc = m.pieces[k];
        var ft = p.importFile(new ImportOptions(new File(DIR + "/" + code + "/" + pc.file)));
        var ly = comp.layers.add(ft);
        ly.motionBlur = true;
        ly.transform.anchorPoint.setValue([0, 0]);
        ly.transform.position.dimensionsSeparated = true;
        ly.transform.xPosition.setValue(padX + pc.x);
        var y0 = m.pad + pc.y;
        ly.transform.yPosition.setValue(y0);
        applyKeys(ly.transform.yPosition, yk, pc.delay + yOff, y0, pc.bounce / 87.0);
        // write-on matte, like the original letters: a thick stroke along the glyph centre line, Trim Paths End 0 -> 100
        var sl = comp.layers.addShape();
        sl.name = "write-" + pc.file;
        var grp = sl.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
        var vecs = grp.property("ADBE Vectors Group");
        var sh = new Shape(); sh.vertices = pc.path; sh.closed = false;
        vecs.addProperty("ADBE Vector Shape - Group").property("ADBE Vector Shape").setValue(sh);
        var stk = vecs.addProperty("ADBE Vector Graphic - Stroke");
        stk.property("ADBE Vector Stroke Width").setValue(pc.stroke);
        stk.property("ADBE Vector Stroke Line Cap").setValue(2);
        stk.property("ADBE Vector Stroke Line Join").setValue(2);
        var trimEnd = sl.property("ADBE Root Vectors Group").addProperty("ADBE Vector Filter - Trim").property("ADBE Vector Trim End");
        for (var q = 0; q < tk.length; q++) trimEnd.setValueAtTime(pc.delay + tOff + tk[q].t, tk[q].v);
        for (var q = 0; q < tk.length; q++)
          trimEnd.setTemporalEaseAtKey(q + 1, [new KeyframeEase(tk[q].is, Math.max(0.1, tk[q].ii))], [new KeyframeEase(tk[q].os, Math.max(0.1, tk[q].oi))]);
        sl.transform.anchorPoint.setValue([0, 0]);
        sl.transform.position.setValue([0, 0]);
        sl.setParentWithJump(ly);
        sl.motionBlur = true;
        sl.moveBefore(ly);
        ly.setTrackMatte(sl, TrackMatteType.ALPHA);
        ly.startTime = 0;
      }
      var rq = p.renderQueue.items.add(comp);
      rq.outputModule(1).applyTemplate("Lossless with Alpha");
      rq.outputModule(1).file = new File(DIR + "/" + code + ".mov");
      P(code + " comp " + W + "x" + H + " dur " + dur.toFixed(3) + " pieces " + m.pieces.length);
    }
    p.save(new File(DIR + "/logo-anim-ae27.aep"));
    P("saved");
  } catch (e) { P("ERR " + e + " line " + e.line); }
  app.endSuppressDialogs(false);
})();
