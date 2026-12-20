// Entry of the detached download worker, bundled into assets/download-worker.cjs. For now it only
// checks its argument; the job runner comes later.
if (!process.argv[2]) {
  process.stderr.write("usage: download-worker <job folder>\n");
}
process.exit(2);
