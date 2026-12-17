import test from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import {
  newRunId,
  createRun,
  readState,
  writeStateAtomic,
  appendEvent,
  listRuns,
  latestRun,
} from "../../src/lib/state.mjs";

function tempDir() {
  return join(tmpdir(), `state-test-${randomUUID()}`);
}

test("newRunId produces ISO timestamp safe for folder names", () => {
  const now = new Date("2024-01-15T10:30:45.123Z");
  const id = newRunId(now);
  assert.equal(id, "2024-01-15T10-30-45-123Z");
  // No colons or dots
  assert.ok(!id.includes(":"));
  assert.ok(!id.includes("."));
});

test("createRun creates run directory with state.json and events.jsonl", async () => {
  const root = tempDir();
  try {
    const { runDir, state } = await createRun(root, { now: new Date("2024-01-15T10:30:45.123Z") });

    assert.ok(runDir.endsWith("2024-01-15T10-30-45-123Z"));
    assert.equal(state.runId, "2024-01-15T10-30-45-123Z");
    assert.equal(state.phase, "running");
    assert.deepEqual(state.queue, []);
    assert.deepEqual(state.stats, { done: 0, parked: 0, failed: 0, modelCalls: 0 });
    assert.equal(state.restarts, 0);

    // Check files exist
    const stateContent = await fs.readFile(join(runDir, "state.json"), "utf8");
    const parsed = JSON.parse(stateContent);
    assert.deepEqual(parsed, state);

    const eventsContent = await fs.readFile(join(runDir, "events.jsonl"), "utf8");
    assert.equal(eventsContent, "");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("readState reads state.json", async () => {
  const root = tempDir();
  try {
    const { runDir, state: expected } = await createRun(root);
    const state = await readState(runDir);
    assert.equal(state.runId, expected.runId);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("writeStateAtomic writes valid JSON atomically", async () => {
  const root = tempDir();
  try {
    const { runDir } = await createRun(root);
    const newState = { ...(await readState(runDir)), phase: "completed", stats: { done: 1, parked: 0, failed: 0, modelCalls: 2 } };

    await writeStateAtomic(runDir, newState);

    const readBack = await readState(runDir);
    assert.equal(readBack.phase, "completed");
    assert.equal(readBack.stats.done, 1);
    assert.equal(readBack.stats.modelCalls, 2);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("appendEvent adds timestamped JSON line to events.jsonl", async () => {
  const root = tempDir();
  try {
    const { runDir } = await createRun(root);

    await appendEvent(runDir, { type: "task.started", taskId: "task-1" });
    await appendEvent(runDir, { type: "task.completed", taskId: "task-1", result: "ok" });

    const content = await fs.readFile(join(runDir, "events.jsonl"), "utf8");
    const lines = content.trim().split("\n");
    assert.equal(lines.length, 2);

    const event1 = JSON.parse(lines[0]);
    assert.equal(event1.type, "task.started");
    assert.equal(event1.taskId, "task-1");
    assert.ok(event1.ts);
    assert.ok(new Date(event1.ts).toString() !== "Invalid Date");

    const event2 = JSON.parse(lines[1]);
    assert.equal(event2.type, "task.completed");
    assert.equal(event2.result, "ok");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("listRuns returns run directories newest first", async () => {
  const root = tempDir();
  try {
    await createRun(root, { now: new Date("2024-01-15T10:00:00.000Z") });
    await createRun(root, { now: new Date("2024-01-15T11:00:00.000Z") });
    await createRun(root, { now: new Date("2024-01-15T09:00:00.000Z") });

    const runs = await listRuns(root);
    assert.equal(runs.length, 3);
    // Newest first
    assert.ok(runs[0].includes("11-00-00"));
    assert.ok(runs[1].includes("10-00-00"));
    assert.ok(runs[2].includes("09-00-00"));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("listRuns returns empty array when runs dir does not exist", async () => {
  const root = tempDir();
  // Don't create runs dir
  const runs = await listRuns(root);
  assert.deepEqual(runs, []);
  await fs.rm(root, { recursive: true, force: true });
});

test("latestRun returns the most recent run or null", async () => {
  const root = tempDir();
  try {
    assert.equal(await latestRun(root), null);

    await createRun(root, { now: new Date("2024-01-15T10:00:00.000Z") });
    await createRun(root, { now: new Date("2024-01-15T11:00:00.000Z") });

    const latest = await latestRun(root);
    assert.ok(latest.includes("11-00-00"));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});