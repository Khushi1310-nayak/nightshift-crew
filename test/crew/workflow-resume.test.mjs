import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SUPERVISOR = fileURLToPath(new URL("../../src/crew/supervisor.mjs", import.meta.url));

const effects = (file) =>
  existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
const count = (entries, op, extra = {}) =>
  entries.filter((e) => e.op === op && Object.entries(extra).every(([key, value]) => e[key] === value)).length;

function runSupervisor(args) {
  const child = spawn(process.execPath, [SUPERVISOR, ...args], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (chunk) => (out += chunk));
  child.stderr.on("data", (chunk) => (out += chunk));
  const done = new Promise((resolve) => child.on("exit", (code, signal) => resolve({ code, signal, out })));
  return { child, done };
}

test("pull the plug: kill mid-task, resume without repeating finished work", { timeout: 180_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-plug-"));
  const runsDir = join(dir, "runs");
  const effectsFile = join(dir, "effects.jsonl");
  let first;
  let second;
  try {
    // Night 1: the fake Tirion hangs on task 2, and we pull the plug.
    first = runSupervisor(["--fake", "--runs-dir", runsDir, "--effects", effectsFile, "--hours", "0.01", "--hang-on", "t-issue-2"]);
    const started = Date.now();
    while (!effects(effectsFile).some((e) => e.op === "tirion.hang")) {
      if (Date.now() - started > 120_000) throw new Error("fake tirion never hung");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    first.child.kill("SIGKILL");
    await first.done;
    first = null;

    const before = effects(effectsFile);
    assert.equal(count(before, "tirion.done", { taskId: "t-issue-1" }), 1, "task 1 finished once before the kill");
    assert.equal(count(before, "git.commit"), 1, "task 1 committed before the kill");

    // Night 2: resume from the last saved checkpoint.
    second = runSupervisor(["--fake", "--resume", "--runs-dir", runsDir, "--effects", effectsFile, "--hours", "0.05"]);
    const resumed = await second.done;
    second = null;
    assert.equal(resumed.code, 0, resumed.out);

    const after = effects(effectsFile);
    // Finished work is not repeated after the restart:
    assert.equal(count(after, "tirion.done", { taskId: "t-issue-1" }), 1, "task 1 not redone");
    assert.equal(count(after, "git.commit"), 2, "one commit per task, each exactly once");
    assert.equal(count(after, "git.revert"), 0, "both fixes accepted, nothing reverted");
    // The in-flight step re-ran exactly once (the documented limit of superstep checkpoints):
    assert.equal(count(after, "tirion.fix", { taskId: "t-issue-2" }), 2, "in-flight fix re-ran once");
    // Earlier finished steps of the interrupted task were restored, not repeated:
    assert.equal(count(after, "sonar.issueDetails", { issueKey: "issue-2" }), 1, "prepare was not repeated");

    // The durable state agrees, and the morning report was written.
    const lastRun = readdirSync(runsDir).sort().at(-1);
    const runDir = join(runsDir, lastRun);
    const state = JSON.parse(readFileSync(join(runDir, "state.json"), "utf8"));
    assert.equal(state.queue.filter((t) => t.status === "done").length, 2, "both tasks done");
    assert.equal(state.restarts, 1, "one restart recorded");
    const report = readFileSync(join(runDir, "morning-report.md"), "utf8");
    assert.match(report, /2 fixed/, "morning report counts both fixes");
  } finally {
    // Never leave a supervisor child behind on failure - it would keep the suite alive.
    for (const handle of [first, second]) {
      if (handle && handle.child.exitCode === null) handle.child.kill("SIGKILL");
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
