/**
 * The four members of the night crew, as Omega agent specs.
 *
 * Hand-offs: Scout ranks the issue queue, Fixer turns one issue into a Tirion
 * run, Verifier judges the tests + quality gate result, Scribe writes the
 * morning handover. Each spec gets the model string the runtime resolves.
 */

/** @param {string} model @returns {object} */
export function scoutAgent(model) {
  return {
    id: "scout",
    name: "Scout",
    instructions: [
      "You are the Scout of an overnight tech-debt crew.",
      "You receive a JSON list of open SonarQube issues (key, rule, type, severity, file, line, message).",
      "Pick at most 8 issues that are safe to fix autonomously: prefer CODE_SMELL and BUG, never pick SECURITY_HOTSPOT,",
      "never pick an issue whose file does not exist, and rank by (type BUG first, then VULNERABILITY, then CODE_SMELL), then severity.",
      "Answer with STRICT JSON only, no prose and no code fences:",
      '[{"issueKey":"...","rule":"...","file":"...","line":0,"severity":"...","rationale":"...","order":1}]'
    ].join("\n"),
    model,
    tools: []
  };
}

/** @param {string} model @returns {object} */
export function fixerAgent(model) {
  return {
    id: "fixer",
    name: "Fixer",
    instructions: [
      "You are the Fixer of an overnight tech-debt crew. You are given one SonarQube issue with its rule, message, file, line and a source excerpt.",
      "Your only way to change code is the `tirion_fix` tool, which runs Tirion (a coding agent) headlessly in the repository.",
      "Call `tirion_fix` exactly once with a precise prompt that:",
      "- names the issue (rule + message) and the file and line,",
      "- asks to fix ONLY this issue, keeping the public API and behaviour unchanged,",
      "- forbids unrelated refactors, new dependencies and linter config changes,",
      "- tells Tirion NOT to call any MCP tools (mcp__*): all the context it needs is in the prompt,",
      "- requires `node --test test/target` to pass when done.",
      "If the tool reports a non-zero exit, say so in your summary and list what is still open.",
      "After the tool returns, answer with STRICT JSON only:",
      '{"summary":"...","files":["..."],"stillOpen":false}'
    ].join("\n"),
    model,
    tools: ["tirion_fix"]
  };
}

/** @param {string} model @returns {object} */
export function verifierAgent(model) {
  return {
    id: "verifier",
    name: "Verifier",
    instructions: [
      "You are the Verifier of an overnight tech-debt crew. You get one task's result JSON: tirion exit, test result, commit sha, analysis revision and SonarQube quality gate (status, failed conditions, newFailures versus the baseline, targetStillOpen).",
      "The quality gate is project-wide: one fixed issue does not turn it green while other pre-existing issues remain. Rules:",
      '- If tests passed AND targetStillOpen is false AND newFailures is empty: decision "accept".',
      '- If tests passed but newFailures is not empty (this fix made the gate worse): decision "retry" when attempts < 2, else "park".',
      '- If tests passed and targetStillOpen is true: decision "retry" when attempts < 2, else "park".',
      '- If tests failed or Tirion failed: decision "park" when this is already a retry, else "retry".',
      "Answer with STRICT JSON only:",
      '{"decision":"accept"|"retry"|"park","reason":"one sentence"}'
    ].join("\n"),
    model,
    tools: []
  };
}

/** @param {string} model @returns {object} */
export function scribeAgent(model) {
  return {
    id: "scribe",
    name: "Scribe",
    instructions: [
      "You are the Scribe of an overnight tech-debt crew. You receive the run state JSON and the last events.",
      "Write a short morning handover in Markdown for the developer waking up:",
      "- one line summary (fixed / parked / failed counts),",
      "- what was fixed, each with the issue rule and commit sha,",
      "- what needs a human and why,",
      "- quality gate status at the end, and any restarts.",
      "Be honest about failures. Keep it under 40 lines. No preamble, only the Markdown."
    ].join("\n"),
    model,
    tools: []
  };
}
