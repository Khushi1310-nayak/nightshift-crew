import test from "node:test";
import assert from "node:assert/strict";

import { sonarClient } from "../../src/lib/sonar.mjs";

function createFakeFetch(responses) {
  let callIndex = 0;
  return async (url, options) => {
    const response = responses[callIndex++];
    if (!response) {
      throw new Error(`No more fake responses for ${url}`);
    }
    if (response instanceof Error) throw response;

    return {
      ok: true,
      status: 200,
      json: async () => response,
      text: async () => JSON.stringify(response),
    };
  };
}

test("sonarClient.listIssues paginates with p/ps and filters OPEN statuses", async () => {
  const fetchImpl = createFakeFetch([
    { issues: [
      { key: "issue1", rule: "rule1", type: "BUG", severity: "MAJOR", component: "file1.js", line: 10, message: "msg1" },
      { key: "issue2", rule: "rule2", type: "CODE_SMELL", severity: "MINOR", component: "file2.js", line: 20, message: "msg2" },
    ], paging: { pageIndex: 1, pageSize: 2, total: 3 } },
    { issues: [
      { key: "issue3", rule: "rule3", type: "VULNERABILITY", severity: "CRITICAL", component: "file3.js", line: 30, message: "msg3" },
    ], paging: { pageIndex: 2, pageSize: 2, total: 3 } },
  ]);

  const client = sonarClient({
    hostUrl: "https://sonarcloud.io",
    token: "test-token",
    projectKey: "test-project",
    organization: "test-org",
    fetchImpl,
  });

  const issues = await client.listIssues({ pageSize: 2 });

  assert.equal(issues.length, 3);
  assert.equal(issues[0].key, "issue1");
  assert.equal(issues[1].key, "issue2");
  assert.equal(issues[2].key, "issue3");
  assert.equal(issues[0].severity, "MAJOR");
  assert.equal(issues[1].type, "CODE_SMELL");
  assert.equal(issues[2].line, 30);
});

test("sonarClient.qualityGate returns status and conditions", async () => {
  const fetchImpl = createFakeFetch([
    {
      projectStatus: {
        status: "ERROR",
        conditions: [
          { metricKey: "coverage", status: "ERROR", actualValue: "65", errorThreshold: "80" },
          { metricKey: "duplicated_lines_density", status: "OK", actualValue: "2", errorThreshold: "5" },
        ],
      },
    },
  ]);

  const client = sonarClient({
    token: "test-token",
    projectKey: "test-project",
    fetchImpl,
  });

  const gate = await client.qualityGate();

  assert.equal(gate.status, "ERROR");
  assert.equal(gate.conditions.length, 2);
  assert.equal(gate.conditions[0].metric, "coverage");
  assert.equal(gate.conditions[0].actualValue, "65");
  assert.equal(gate.conditions[0].errorThreshold, "80");
});

test("sonarClient.lastAnalysis returns revision and date", async () => {
  const fetchImpl = createFakeFetch([
    { analyses: [{ key: "abc123", revision: "abc123", date: "2024-01-15T10:30:00+0000" }] },
  ]);

  const client = sonarClient({
    token: "test-token",
    projectKey: "test-project",
    fetchImpl,
  });

  const analysis = await client.lastAnalysis();

  assert.equal(analysis.revision, "abc123");
  assert.equal(analysis.date, "2024-01-15T10:30:00+0000");
});

test("sonarClient.lastAnalysis returns null when no analyses", async () => {
  const fetchImpl = createFakeFetch([{ analyses: [] }]);

  const client = sonarClient({
    token: "test-token",
    projectKey: "test-project",
    fetchImpl,
  });

  const analysis = await client.lastAnalysis();
  assert.equal(analysis.revision, null);
  assert.equal(analysis.date, null);
});

test("sonarClient.waitForAnalysis resolves when revision appears", async () => {
  let callCount = 0;
  const fetchImpl = async (url) => {
    callCount++;
    if (callCount === 1) {
      return { ok: true, json: async () => ({ analyses: [{ revision: "old", date: "2024-01-15T10:00:00+0000" }] }) };
    }
    if (callCount === 2) {
      return { ok: true, json: async () => ({ analyses: [{ revision: "abc123", date: "2024-01-15T10:30:00+0000" }] }) };
    }
    return { ok: true, json: async () => ({ analyses: [{ revision: "abc123", date: "2024-01-15T10:30:00+0000" }] }) };
  };

  const client = sonarClient({
    token: "test-token",
    projectKey: "test-project",
    fetchImpl,
  });

  const analysis = await client.waitForAnalysis({ revision: "abc123", timeoutMs: 5000, pollMs: 10 });
  assert.equal(analysis.revision, "abc123");
});

test("sonarClient.waitForAnalysis throws on timeout with last seen revision", async () => {
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({ analyses: [{ revision: "old-sha", date: "2024-01-15T10:00:00+0000" }] }),
  });

  const client = sonarClient({
    token: "test-token",
    projectKey: "test-project",
    fetchImpl,
  });

  await assert.rejects(
    client.waitForAnalysis({ revision: "new-sha", timeoutMs: 50, pollMs: 10 }),
    /Timeout waiting for analysis of revision new-sha. Last seen: old-sha/
  );
});

test("sonarClient.issueDetails returns rule, message, component, line, and source", async () => {
  const fetchImpl = createFakeFetch([
    { issues: [{ key: "issue-1", rule: "js:S123", type: "BUG", severity: "MAJOR", component: "src/file.js", line: 42, message: "Fix this bug" }] },
    { rule: { key: "js:S123", name: "Rule name", description: "Rule description" } },
    { sources: [{ lines: [{ code: "const x = 1;" }, { code: "const y = 2;" }] }] },
  ]);

  const client = sonarClient({
    token: "test-token",
    projectKey: "test-project",
    fetchImpl,
  });

  const details = await client.issueDetails("issue-1");

  assert.equal(details.key, "issue-1");
  assert.equal(details.rule, "js:S123");
  assert.equal(details.ruleName, "Rule name");
  assert.equal(details.ruleDescription, "Rule description");
  assert.equal(details.component, "src/file.js");
  assert.equal(details.line, 42);
  assert.equal(details.message, "Fix this bug");
  assert.ok(details.source.includes("const x = 1;"));
  assert.ok(details.source.includes("const y = 2;"));
});

test("sonarClient.issueDetails works without source when line not available", async () => {
  const fetchImpl = createFakeFetch([
    { issues: [{ key: "issue-2", rule: "js:S456", type: "CODE_SMELL", severity: "MINOR", component: "src/file.js", line: null, message: "No line" }] },
    { rule: { key: "js:S456", name: "Rule", description: "Desc" } },
  ]);

  const client = sonarClient({
    token: "test-token",
    projectKey: "test-project",
    fetchImpl,
  });

  const details = await client.issueDetails("issue-2");
  assert.equal(details.line, null);
  assert.equal(details.source, null);
});