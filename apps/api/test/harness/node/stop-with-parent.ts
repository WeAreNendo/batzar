import cluster from "node:cluster";

// Loaded with `--import` into the server that ./entry.test.ts starts, before its entry point: it
// stops the server once the process of the tests is gone, however it ended. `vp run` kills the tests
// of the API when those of another package fail, and their server would run on, attached to no
// parent (#361). The tests hold the other end of its standard input, which the system closes with
// them. The processes that the primary forks end with it.

if (cluster.isPrimary) {
  process.stdin.once("close", () => process.kill(process.pid, "SIGTERM"));
  process.stdin.resume();
  // The input alone does not keep a server that stopped alive.
  if ("unref" in process.stdin) {
    process.stdin.unref();
  }
}
