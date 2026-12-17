import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { functionModel } from "@future-agi/omega-core/testing";
import { fixerAgent, verifierAgent } from "./agents.mjs";

/**
 * Offline deps for `supervisor --fake` and the pull-the-plug test.
 * The model is a function model (no key, no network): it plays the Fixer and
 * the Verifier from what the request contains. Every side effect is appended
 * to an effects file so a test can count how many times each step really ran.
 */
export function createFakeDeps({ effectsFile, hangOn = null, root, runDir, getState, saveState, appendEvent, issues }) {
  const record = (entry) => appendFileSync(effectsFile, `${JSON.stringify({ ts: Date.now(), ...entry })}\n`);
  const effects = () =>
    existsSync(effectsFile)
      ? readFileSync(effectsFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line))
      : [];

  const sonar = {
    issueDetails: async (issueKey) => {
      record({ op: "sonar.issueDetails", issueKey });
      return { key: issueKey, rule: "javascript:S0000", file: "src/target/fake.mjs", line: 1, message: "fake issue", excerpt: "const x = 1;" };
    },
    qualityGate: async () => {
      record({ op: "sonar.gate" });
      return { status: "OK", failed: [] };
    },
    waitForAnalysis: async ({ revision }) => {
      record({ op: "sonar.wait", revision });
      return { revision, date: new Date().toISOString() };
    },
    lastAnalysis: async () => ({ revision: "x", date: new Date().toISOString() }),
    listIssues: async () => issues
  };

  const git = {
    commitAll: (message) => {
      const sha = `sha${effects().filter((e) => e.op === "git.commit").length + 1}`;
      record({ op: "git.commit", sha, message });
      return sha;
    },
    push: () => record({ op: "git.push" }),
    revertCommit: (sha) => record({ op: "git.revert", sha }),
    hasCommit: (sha) => effects().some((e) => e.op === "git.commit" && e.sha === sha),
    currentSha: () => "sha0"
  };

  const runTirionImpl = async ({ taskId, logPath }) => {
    record({ op: "tirion.fix", taskId });
    if (hangOn && taskId === hangOn) {
      record({ op: "tirion.hang", taskId });
      await new Promise(() => setInterval(() => {}, 1000)); // killed by the test
    }
    record({ op: "tirion.done", taskId });
    return { exitCode: 0, sessionId: `sess_fake_${taskId}` };
  };

  const respond = (request) => {
    const toolNames = (request.tools ?? []).map((t) => t.name);
    const messages = request.messages ?? [];
    const last = messages[messages.length - 1];
    if (toolNames.includes("tirion_fix")) {
      if (last?.role === "tool") {
        return { content: JSON.stringify({ summary: "fake fix applied", files: ["fake"], stillOpen: false }) };
      }
      const text = messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
      const taskId = String(text).match(/Task id: (\S+)/)?.[1] ?? "t-unknown";
      return {
        content: "",
        toolCalls: [{ id: `call_${taskId}`, name: "tirion_fix", arguments: { taskId, prompt: `Fix the fake issue in ${taskId}` } }]
      };
    }
    return { content: JSON.stringify({ decision: "accept", reason: "fake verifier: gate OK" }) };
  };

  const provider = functionModel({ id: "scripted-crew", respond });
  return {
    root,
    runDir,
    sonar,
    git,
    runTirionImpl,
    getState,
    saveState,
    appendEvent,
    provider,
    agents: { fixer: fixerAgent(provider.id), verifier: verifierAgent(provider.id) },
    idleMs: 50,
    exitWhenIdle: true
  };
}
