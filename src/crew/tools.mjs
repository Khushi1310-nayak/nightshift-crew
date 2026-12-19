import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { tool } from "@future-agi/omega-core";

/**
 * The crew's tools. Every tool is idempotent through artifacts on disk, so a
 * step that was in flight when the process died can safely run again after a
 * resume: it finds its own earlier output and returns it instead of redoing
 * the work.
 *
 * deps: {
 *   root, runDir,
 *   sonar: { issueDetails, qualityGate, waitForAnalysis, lastAnalysis },
 *   git: { commitAll, push, revertCommit, hasCommit, currentSha },
 *   runTirionImpl: (opts) => Promise<{ exitCode, sessionId }>,
 *   getState, saveState: () => object / (state) => void,
 *   appendEvent: (event) => void,
 *   testArgs?: string[]  // default ["--test", "test/target"]
 * }
 */
export function createCrewTools(deps) {
  const { root, runDir, sonar, git, runTirionImpl, getState, saveState, appendEvent } = deps;
  const testArgs = deps.testArgs ?? ["--test", "test/target/*.test.mjs"];

  const taskDir = (taskId) => join(runDir, "tasks", taskId);
  const taskOf = (taskId) => {
    const task = getState().queue.find((t) => t.taskId === taskId);
    if (!task) throw new Error(`unknown task ${taskId}`);
    return task;
  };
  const updateTask = (taskId, patch) => {
    const state = getState();
    const task = state.queue.find((t) => t.taskId === taskId);
    Object.assign(task, patch);
    saveState(state);
    return task;
  };

  const prepareTask = tool({
    name: "prepare_task",
    description: "Load the SonarQube issue for this task (rule, file, line, source excerpt) and save it in the run folder.",
    inputSchema: { taskId: "string" },
    execute: async ({ taskId }) => {
      const task = taskOf(taskId);
      const dir = taskDir(taskId);
      mkdirSync(dir, { recursive: true });
      const file = join(dir, "issue.json");
      if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")); // idempotent
      const issue = await sonar.issueDetails(task.issueKey);
      writeFileSync(file, JSON.stringify(issue, null, 2));
      appendEvent({ kind: "task.prepared", taskId, detail: `${issue.rule} ${issue.file}:${issue.line}` });
      return issue;
    }
  });

  const tirionFix = tool({
    name: "tirion_fix",
    description: "Run Tirion headlessly in the repository with the given prompt. This is the only way the crew changes code.",
    inputSchema: { taskId: "string", prompt: "string" },
    execute: async ({ taskId, prompt }) => {
      const logPath = join(runDir, "tirion", `${taskId}.log`);
      mkdirSync(join(runDir, "tirion"), { recursive: true });
      if (existsSync(logPath)) {
        const log = readFileSync(logPath, "utf8");
        const completion = log.match(/tirion: completed .* session (sess_[a-z0-9]+)/);
        if (completion) return { exitCode: 0, sessionId: completion[1], cached: true }; // idempotent
      }
      appendEvent({ kind: "tirion.started", taskId });
      const result = await runTirionImpl({ taskId, prompt, cwd: root, logPath, env: { SONAR_TOKEN: process.env.SONAR_TOKEN ?? "" } });
      updateTask(taskId, { tirionSession: result.sessionId ?? null });
      appendEvent({ kind: "tirion.finished", taskId, detail: `exit ${result.exitCode} ${result.sessionId ?? ""}`.trim() });
      if (result.exitCode !== 0) throw new Error(`Tirion exited ${result.exitCode}; see ${logPath}`);
      return { exitCode: result.exitCode, sessionId: result.sessionId ?? null };
    }
  });

  const runTests = tool({
    name: "run_tests",
    description: "Run the target app's test suite in the repository and save the output to the task folder.",
    inputSchema: { taskId: "string" },
    execute: ({ taskId }) => {
      const dir = taskDir(taskId);
      mkdirSync(dir, { recursive: true });
      return new Promise((resolve) => {
        const child = spawn(process.execPath, testArgs, { cwd: root });
        let out = "";
        child.stdout.on("data", (chunk) => (out += chunk));
        child.stderr.on("data", (chunk) => (out += chunk));
        child.on("exit", (code) => {
          writeFileSync(join(dir, "tests.log"), out);
          const failures = out.split(/\r?\n/).filter((line) => /(?:^\u2716|^not ok|fail \d+)/i.test(line)).slice(0, 10);
          appendEvent({ kind: "tests.finished", taskId, detail: code === 0 ? "passed" : "failed" });
          resolve({ passed: code === 0, failures });
        });
      });
    }
  });

  const commitFix = tool({
    name: "commit_fix",
    description: "Commit the working tree with a message naming the issue. Idempotent: returns the recorded sha when already committed.",
    inputSchema: { taskId: "string", issueKey: "string" },
    execute: async ({ taskId, issueKey }) => {
      const task = taskOf(taskId);
      if (task.commitSha && (await git.hasCommit(task.commitSha))) return { sha: task.commitSha, skipped: true };
      const sha = await git.commitAll(
        `fix(${issueKey}): ${task.rule ?? "sonar issue"}\n\nNight Shift crew task ${taskId}.`,
        ["src", "test", "docs", "package.json", "package-lock.json", "sonar-project.properties", "README.md"]
      );
      if (!sha) {
        appendEvent({ kind: "commit.empty", taskId });
        return { sha: null, skipped: "no-changes" };
      }
      updateTask(taskId, { commitSha: sha });
      appendEvent({ kind: "commit.created", taskId, detail: sha.slice(0, 8) });
      return { sha, skipped: false };
    }
  });

  const pushAndAnalyze = tool({
    name: "push_and_analyze",
    description: "Push the fix to main and wait until SonarQube has analyzed that exact commit.",
    inputSchema: { taskId: "string" },
    execute: async ({ taskId }) => {
      const task = taskOf(taskId);
      if (!task.commitSha) return { analyzed: false, reason: "no-commit" };
      if (task.analysisRevision === task.commitSha) return { analyzed: true, revision: task.commitSha, cached: true }; // idempotent
      await git.push();
      appendEvent({ kind: "analysis.waiting", taskId, detail: task.commitSha.slice(0, 8) });
      const analysis = await sonar.waitForAnalysis({ revision: task.commitSha });
      updateTask(taskId, { analysisRevision: task.commitSha, analysisDate: analysis.date ?? null });
      appendEvent({ kind: "analysis.done", taskId, detail: analysis.date ?? "" });
      return { analyzed: true, revision: task.commitSha, date: analysis.date ?? null };
    }
  });

  const qualityGate = tool({
    name: "quality_gate",
    description: "Read the SonarQube Cloud quality gate for the project and save it with the task.",
    inputSchema: { taskId: "string" },
    execute: async ({ taskId }) => {
      const gate = await sonar.qualityGate();
      const task = taskOf(taskId);
      let targetStillOpen = null;
      try {
        const open = await sonar.listIssues();
        targetStillOpen = open.some((issue) => issue.key === task.issueKey);
      } catch {
        // Issue check is best effort; the gate still counts.
      }
      const state = getState();
      if (!state.baselineGate) {
        state.baselineGate = { status: gate.status, failed: (gate.conditions ?? []).filter((c) => c.status !== "OK").map((c) => c.metric) };
        saveState(state);
      }
      const failed = (gate.conditions ?? []).filter((c) => c.status !== "OK").map((c) => c.metric);
      const newFailures = failed.filter((metric) => !(state.baselineGate.failed ?? []).includes(metric));
      const dir = taskDir(taskId);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "gate.json"), JSON.stringify({ gate, targetStillOpen, baseline: state.baselineGate }, null, 2));
      appendEvent({ kind: "gate.checked", taskId, status: gate.status, detail: `failed: ${failed.join(",") || "none"}; new: ${newFailures.join(",") || "none"}; target open: ${targetStillOpen}` });
      return { status: gate.status, failed, newFailures, targetStillOpen, baseline: state.baselineGate };
    }
  });

  const finalizeTask = tool({
    name: "finalize_task",
    description: "Apply the Verifier's decision: keep the fix, revert and requeue, or revert and park.",
    inputSchema: { taskId: "string", decision: "string" },
    execute: async ({ taskId, decision }) => {
      // Double-apply guard: a resumed step that already finalized is a no-op.
      const task = taskOf(taskId);
      if (["done", "parked", "failed"].includes(task.status)) return { alreadyFinalized: true, status: task.status };

      let parsed;
      try {
        const text = String(decision);
        const start = text.indexOf("{");
        const end = text.lastIndexOf("}");
        parsed = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text);
      } catch {
        parsed = { decision: "park", reason: "verifier output was not JSON" };
      }
      const verdict = parsed.decision ?? "park";
      const reason = parsed.reason ?? "";

      if (verdict === "accept") {
        updateTask(taskId, { status: "done", summary: reason });
        appendEvent({ kind: "task.accepted", taskId, detail: reason });
        return { status: "done", decision: verdict };
      }

      if (task.commitSha && (await git.hasCommit(task.commitSha))) {
        await git.revertCommit(task.commitSha);
        await git.push();
        appendEvent({ kind: "commit.reverted", taskId, detail: task.commitSha.slice(0, 8) });
      }

      if (verdict === "retry" && (task.attempts ?? 1) < 2) {
        // Archive the checkpoint and the Tirion log, or the next attempt would
        // just replay the old result instead of trying again.
        const checkpoint = join(runDir, "checkpoints", `${taskId}.json`);
        if (existsSync(checkpoint)) renameSync(checkpoint, `${checkpoint}.attempt${task.attempts ?? 1}`);
        const log = join(runDir, "tirion", `${taskId}.log`);
        if (existsSync(log)) renameSync(log, `${log}.attempt${task.attempts ?? 1}`);
        updateTask(taskId, { status: "queued", commitSha: null, analysisRevision: null, tirionSession: null, reason });
        appendEvent({ kind: "task.retried", taskId, detail: reason });
        return { status: "queued", decision: verdict };
      }

      updateTask(taskId, { status: "parked", reason });
      appendEvent({ kind: "task.parked", taskId, detail: reason });
      return { status: "parked", decision: verdict };
    }
  });

  return [prepareTask, tirionFix, runTests, commitFix, pushAndAnalyze, qualityGate, finalizeTask];
}
