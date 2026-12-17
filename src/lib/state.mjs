import { promises as fs } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

/**
 * Generate a run ID from a timestamp, safe for folder names.
 * Uses ISO timestamp with colons replaced and milliseconds.
 */
export function newRunId(now = new Date()) {
  return now.toISOString().replace(/[:.]/g, "-");
}

/**
 * Create a new run directory with initial state and events files.
 */
export async function createRun(rootDir, { now = new Date() } = {}) {
  const runId = newRunId(now);
  const runDir = join(rootDir, "runs", runId);
  await fs.mkdir(runDir, { recursive: true });

  const initialState = {
    runId,
    startedAt: now.toISOString(),
    deadlineAt: null,
    phase: "running",
    queue: [],
    currentTaskId: null,
    stats: { done: 0, parked: 0, failed: 0, modelCalls: 0 },
    restarts: 0,
  };

  await writeStateAtomic(runDir, initialState);
  await fs.writeFile(join(runDir, "events.jsonl"), "", "utf8");

  return { runDir, state: initialState };
}

/**
 * Read state.json from a run directory.
 */
export async function readState(runDir) {
  const statePath = join(runDir, "state.json");
  const content = await fs.readFile(statePath, "utf8");
  return JSON.parse(content);
}

/**
 * Write state atomically: write to temp file then rename.
 */
export async function writeStateAtomic(runDir, state) {
  const statePath = join(runDir, "state.json");
  const tmpPath = join(tmpdir(), `state-${randomUUID()}.tmp`);
  await fs.writeFile(tmpPath, JSON.stringify(state, null, 2), "utf8");
  await fs.rename(tmpPath, statePath);
}

/**
 * Append an event to events.jsonl with a timestamp.
 */
export async function appendEvent(runDir, event) {
  const eventsPath = join(runDir, "events.jsonl");
  const entry = { ...event, ts: new Date().toISOString() };
  await fs.appendFile(eventsPath, JSON.stringify(entry) + "\n", "utf8");
}

/**
 * List all runs under rootDir/runs, newest first.
 */
export async function listRuns(rootDir) {
  const runsDir = join(rootDir, "runs");
  try {
    const entries = await fs.readdir(runsDir, { withFileTypes: true });
    const dirs = entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .reverse();
    return dirs.map((name) => join(runsDir, name));
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

/**
 * Get the latest run directory, or null if none.
 */
export async function latestRun(rootDir) {
  const runs = await listRuns(rootDir);
  return runs[0] ?? null;
}