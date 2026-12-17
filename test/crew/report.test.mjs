import test from "node:test";
import assert from "node:assert/strict";
import { buildMorningReport } from "../../src/crew/report.mjs";

test("morning report lists fixed, parked, restarts and the gate", () => {
  const state = {
    runId: "2026-12-18T01-00-00-000Z",
    startedAt: "2026-12-18T01:00:00.000Z",
    deadlineAt: "2026-12-18T07:00:00.000Z",
    restarts: 1,
    queue: [
      { taskId: "t-a", issueKey: "issue-a", rule: "javascript:S3923", status: "done", commitSha: "abcdef123456", summary: "gate OK" },
      { taskId: "t-b", issueKey: "issue-b", rule: "javascript:S2068", status: "parked", reason: "gate still red", attempts: 2 },
      { taskId: "t-c", issueKey: "issue-c", rule: "javascript:S7773", status: "queued" }
    ]
  };
  const events = [
    { ts: "2026-12-18T01:00:01.000Z", kind: "run.started" },
    { ts: "2026-12-18T03:12:00.000Z", kind: "run.resumed", detail: "restart 1" },
    { ts: "2026-12-18T05:00:00.000Z", kind: "gate.checked", status: "ERROR", detail: "new_security_rating" },
    { ts: "2026-12-18T06:00:00.000Z", kind: "gate.checked", status: "OK" }
  ];
  const report = buildMorningReport({ state, events });
  assert.match(report, /1 fixed/);
  assert.match(report, /1 parked/);
  assert.match(report, /Restarts \(pull-the-plug\): 1/);
  assert.match(report, /Quality gate at the end: \*\*OK\*\*/);
  assert.match(report, /issue-b/);
  assert.match(report, /gate still red/);
  assert.match(report, /still open/i);
});
