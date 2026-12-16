var f=new File("/private/tmp/claude-501/s/953090049543/scratchpad/ae/ping.txt");f.open("w");
f.write((app.project.file?app.project.file.fsName:"untitled")+" dirty="+app.project.dirty+" rq="+app.project.renderQueue.numItems);f.close();
