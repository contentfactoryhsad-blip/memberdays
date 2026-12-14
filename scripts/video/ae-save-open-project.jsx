var dst = new File("/Users/jungjun.park/Desktop/AE2027-untitled-20261214.aep");
var f = new File("/private/tmp/claude-501/s/953090049543/scratchpad/ae/state.txt"); f.open("w");
try { if (!app.project.file && !dst.exists) { app.project.save(dst); } f.write((app.project.file ? app.project.file.fsName : "untitled") + "|dirty=" + app.project.dirty + "|items=" + app.project.numItems); }
catch (e) { f.write("ERR " + e); }
f.close();
