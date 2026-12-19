#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createProviderFromModel } from "@future-agi/omega-core";
import { appendEvent, newRunId, readState } from "../lib/state.mjs";
import { sonarClient } from "../lib/sonar.mjs";
import { runTirion } from "../lib/tirion.mjs";
import * as gitops from "../lib/gitops.mjs";
import { crewConfig, loadEnv } from "./config.mjs";
import { fixerAgent, verifierAgent } from "./agents.mjs";
import { createCrewTools } from "./tools.mjs";
import { runTask } from "./workflow.mjs";
import { buildMorningReport } from "./report.mjs";
import { createFakeDeps } from "./fakes.mjs";

/**
 * The night-shift supervisor.
 *
 *   node src/crew/supervisor.mjs --hours 6        start the shift
 *   node src/crew/supervisor.mjs --resume         after a crash / pulled plug
 *   node src/crew/supervisor.mjs --fake ...       offline mode for tests
 *
 * Durable state lives in runs/<runId>/: state.json (atomic), checkpoint
 * per task (atomic), events.jsonl. A kill between supersteps loses nothing;
 * the next start resumes from the saved checkpoint.
 */

const TRANSIENT = ["fixing", "testing", "committing", "verifying"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

export function parseArgs(argv) {
  const opts = { hours: 6, resume: false, maxTasks: Infinity, fake: false, hangOn: null, effects: null, runsDir: null, idleMs: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--resume") opts.resume = true;
    else if (arg === "--fake") opts.fake = true;
    else if (arg === "--hours") opts.hours = Number(argv[++i]);
    else if (arg === "--max-tasks") opts.maxTasks = Number(argv[++i]);
    else if (arg === "--hang-on") opts.hangOn = argv[++i];
    else if (arg === "--effects") opts.effects = argv[++i];
    else if (arg === "--runs-dir") opts.runsDir = argv[++i];
    else if (arg === "--idle-ms") opts.idleMs = Number(argv[++i]);
  }
  return opts;
}

const readEvents = (runDir) => {
  const file = join(runDir, "events.jsonl");
  return existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
};

const runDirs = (runsDir) =>
  existsSync(runsDir)
    ? readdirSync(runsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(runsDir, entry.name))
        .sort()
        .reverse()
    : [];

/** Atomic synchronous state write (tmp + rename). */
function makeStore(runDir) {
  const statePath = join(runDir, "state.json");
  return {
    get: () => {
      try {
        return JSON.parse(readFileSync(statePath, "utf8"));
      } catch (error) {
        if (error.code === "EMFILE") {
          const resources = process.getActiveResourcesInfo();
          console.error(`EMFILE reading state: ${resources.length} active resources`, resources.slice(0, 20));
        }
        throw error;
      }
    },
    save: (state) => {
      writeFileSync(`${statePath}.tmp`, JSON.stringify(state, null, 2));
      renameSync(`${statePath}.tmp`, statePath);
    },
    append: (event) => appendEvent(runDir, event)
  };
}

export async function startRun(runsDir, hours, now = new Date()) {
  const runId = newRunId(now);
  const runDir = join(runsDir, runId);
  mkdirSync(runDir, { recursive: true });
  const state = {
    runId,
    startedAt: now.toISOString(),
    deadlineAt: new Date(now.getTime() + hours * 3600_000).toISOString(),
    phase: "running",
    queue: [],
    currentTaskId: null,
    stats: { tasksStarted: 0, done: 0, parked: 0, failed: 0 },
    restarts: 0
  };
  makeStore(runDir).save(state);
  await appendEvent(runDir, { kind: "run.started", detail: `pid ${process.pid}, ${hours}h shift` });
  return { runDir, state };
}

export async function resumeRun(runsDir) {
  const runDir = runDirs(runsDir).find((dir) => {
    try {
      return JSON.parse(readFileSync(join(dir, "state.json"), "utf8")).phase !== "finished";
    } catch {
      return false;
    }
  });
  if (!runDir) throw new Error(`no unfinished run under ${runsDir}`);
  const store = makeStore(runDir);
  const state = store.get();
  state.restarts = (state.restarts ?? 0) + 1;
  state.phase = "running";
  store.save(state);
  await store.append({ kind: "run.resumed", detail: `restart ${state.restarts}, pid ${process.pid}` });
  return { runDir, state };
}

/** Production deps: real SonarQube client, real Tirion runner, real git. */
export function buildRealDeps({ cfg, runDir, store }) {
  const sonar = sonarClient({ hostUrl: cfg.hostUrl, token: cfg.token, projectKey: cfg.projectKey, organization: cfg.organization });
  const provider = createProviderFromModel(cfg.model);
  return {
    root: cfg.root,
    runDir,
    sonar,
    provider,
    git: {
      commitAll: (message, paths) => gitops.commitAll(cfg.root, message, paths),
      push: () => gitops.push(cfg.root),
      revertCommit: (sha) => gitops.revertCommit(cfg.root, sha),
      hasCommit: (sha) => gitops.hasCommit(cfg.root, sha),
      currentSha: () => gitops.currentSha(cfg.root)
    },
    runTirionImpl: (options) => runTirion(options),
    getState: store.get,
    saveState: store.save,
    appendEvent: store.append,
    agents: { fixer: fixerAgent(cfg.model), verifier: verifierAgent(cfg.model) },
    idleMs: 60_000
  };
}

/** Next task: an interrupted one (resume it) first, then the queue. */
export function pickTask(state, now = Date.now()) {
  const eligible = (task) => !task.eligibleAt || Date.parse(task.eligibleAt) <= now;
  const interrupted = state.queue.find((task) => TRANSIENT.includes(task.status) && (task.attempts ?? 0) < 2 && eligible(task));
  if (interrupted) return { task: interrupted, resuming: true };
  const queued = state.queue.find((task) => task.status === "queued" && (task.attempts ?? 0) < 2 && eligible(task));
  return queued ? { task: queued, resuming: false } : null;
}

/**
 * Record a failed attempt. A rate limit or quota error is not the task's
 * fault: requeue it with a cooldown instead of burning an attempt.
 */
export function settleFailure(item, detail) {
  if (/429|rate.?limit|free-models-per-day|quota|too many requests/i.test(detail)) {
    item.status = "queued";
    item.attempts = Math.max(0, (item.attempts ?? 1) - 1);
    item.eligibleAt = new Date(Date.now() + 45 * 60_000).toISOString();
    item.reason = `rate limited; retry after ${item.eligibleAt}`;
    return "requeued-after-rate-limit";
  }
  item.status = (item.attempts ?? 1) >= 2 ? "failed" : "queued";
  item.reason = detail;
  return item.status;
}

async function runOneTask({ task, resuming }, deps) {
  const state = deps.getState();
  const current = state.queue.find((item) => item.taskId === task.taskId);
  current.attempts = (current.attempts ?? 0) + 1; // every pick counts, resume included
  if (!resuming) {
    current.status = "fixing";
    state.stats.tasksStarted = (state.stats.tasksStarted ?? 0) + 1;
  }
  state.currentTaskId = current.taskId;
  deps.saveState(state);
  deps.appendEvent({ kind: "task.picked", taskId: current.taskId, detail: resuming ? "resume" : `attempt ${current.attempts}` });

  try {
    const outcome = await runTask({ task: current, deps });
    // A workflow can end "failed" without throwing (e.g. the model was rate-limited
    // past its retries). Settle it so the shift keeps going.
    if (outcome?.status === "failed") {
      const detail = String(outcome.output?.error ?? "workflow failed").slice(0, 300);
      deps.appendEvent({ kind: "task.error", taskId: current.taskId, detail });
      const after = deps.getState();
      const item = after.queue.find((entry) => entry.taskId === task.taskId);
      settleFailure(item, detail);
      deps.saveState(after);
    }
  } catch (error) {
    deps.appendEvent({ kind: "task.error", taskId: current.taskId, detail: String(error?.message ?? error).slice(0, 300) });
    const after = deps.getState();
    const item = after.queue.find((entry) => entry.taskId === task.taskId);
    if (TRANSIENT.includes(item.status)) settleFailure(item, String(error?.message ?? error).slice(0, 300));
    deps.saveState(after);
  }

  const final = deps.getState();
  final.currentTaskId = null;
  final.stats.done = final.queue.filter((item) => item.status === "done").length;
  final.stats.parked = final.queue.filter((item) => item.status === "parked").length;
  final.stats.failed = final.queue.filter((item) => item.status === "failed").length;
  deps.saveState(final);
}

async function refill(deps, state) {
  const issues = await deps.sonar.listIssues();
  const known = new Set(state.queue.map((task) => task.issueKey));
  const fresh = issues.filter((issue) => !known.has(issue.key) && issue.type !== "SECURITY_HOTSPOT");
  if (fresh.length === 0) return 0;
  for (const issue of fresh) {
    state.queue.push({
      taskId: `t-${issue.key}`,
      issueKey: issue.key,
      rule: issue.rule,
      file: issue.component,
      line: issue.line,
      severity: issue.severity,
      type: issue.type,
      status: "queued",
      attempts: 0
    });
  }
  deps.saveState(state);
  deps.appendEvent({ kind: "queue.refilled", detail: `${fresh.length} new issues` });
  return fresh.length;
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  loadEnv();
  const cfg = crewConfig();
  const runsDir = opts.runsDir ?? cfg.runsDir;
  const { runDir } = opts.resume ? await resumeRun(runsDir) : await startRun(runsDir, opts.hours);
  const store = makeStore(runDir);

  const deps = opts.fake
    ? createFakeDeps({
        effectsFile: opts.effects,
        hangOn: opts.hangOn,
        root: cfg.root,
        runDir,
        getState: store.get,
        saveState: store.save,
        appendEvent: store.append,
        issues: [
          { key: "issue-1", rule: "javascript:S0001", type: "CODE_SMELL", severity: "MAJOR", component: "src/target/fake.mjs", line: 1 },
          { key: "issue-2", rule: "javascript:S0002", type: "BUG", severity: "MAJOR", component: "src/target/fake.mjs", line: 2 }
        ]
      })
    : buildRealDeps({ cfg, runDir, store });
  deps.toolList = createCrewTools(deps);
  if (opts.idleMs !== null) deps.idleMs = opts.idleMs;

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      // Synchronous on purpose: the line must land before the process exits.
      appendFileSync(join(runDir, "events.jsonl"), `${JSON.stringify({ kind: "run.signalled", detail: signal, ts: new Date().toISOString() })}\n`);
      process.exit(0);
    });
  }

  const deadline = new Date(store.get().deadlineAt).getTime();
  while (Date.now() < deadline) {
    const state = store.get();
    if ((state.stats.tasksStarted ?? 0) >= opts.maxTasks) break;
    const picked = pickTask(state);
    if (picked) {
      await runOneTask(picked, deps);
      await sleep(2000); // pace retries so a failing task cannot spin
      continue;
    }
    const added = await refill(deps, state);
    if (added > 0) continue;
    await store.append({ kind: "crew.idle" });
    if (deps.exitWhenIdle) break;
    await sleep(Math.min(deps.idleMs ?? 60_000, Math.max(0, deadline - Date.now())));
  }

  const final = store.get();
  final.phase = "finished";
  store.save(final);
  await store.append({ kind: "run.finished" });
  const report = buildMorningReport({ state: final, events: readEvents(runDir) });
  writeFileSync(join(runDir, "morning-report.md"), report);
  return { runDir, report };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .then(({ runDir }) => console.log(`run finished: ${runDir}`))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
