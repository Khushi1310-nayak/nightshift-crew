# Tirion session C - the crew

Build the Omega crew that runs the night shift. Read `docs/crew-design.md`
first, and read the installed Omega packages under `node_modules/@future-agi/`
(omega-core, omega-sdk, omega-memory) to match their real API - do not invent
APIs. Use the infrastructure modules from `src/lib/` (state, sonar, tirion,
gitops).

Create exactly these files:

1. `src/crew/agents.mjs` - agent specs (the shape Omega's agent steps take):
   - `scoutAgent()` - "You rank SonarQube issues for a safe overnight fix
     queue." Input is a JSON list of issues. Output strict JSON only:
     `[{"issueKey","rule","file","line","severity","rationale","order"}]`,
     max 8, safest and highest-value first, never pick security hotspots.
   - `fixerAgent()` - "You write the exact prompt for Tirion, the coding agent
     that edits the repository." Input is one issue with its rule, message,
     file, line and source excerpt. It must call the `tirion_fix` tool with a
     precise prompt: fix only this issue, keep the public API and tests
     passing, no unrelated refactors, run `npm test`. Output JSON
     `{"summary": "...", "files": [...]}` after the tool returns.
   - `verifierAgent()` - input is the task result JSON (tests, commit sha,
     analysis revision, quality gate). Output strict JSON
     `{"decision": "accept" | "retry" | "park", "reason": "..."}`.
     Accept only when tests passed and the gate is OK; retry once when the gate
     failed on new code; park when retrying cannot help.
   - `scribeAgent()` - writes a short morning handover from the run summary:
     what got fixed, what was parked and why, gate status, what needs a human.

2. `src/crew/tools.mjs` - tool definitions for the workflow tool registry
   (each `tool({ name, description, inputSchema, execute })`):
   - `prepare_task` - loads the issue from SonarQube (issueDetails), writes
     `runs/<runId>/tasks/<taskId>/issue.json`, returns it.
   - `tirion_fix` - runs `runTirion` with the prompt from the Fixer agent,
     log to `runs/<runId>/tirion/<taskId>.log`, passes `SONAR_TOKEN` from the
     environment through to Tirion so its Sonar MCP tools work. Returns
     `{ exitCode, sessionId }`; fails the step on non-zero exit.
   - `run_tests` - `npm test` in the repo, saves output to the task folder,
     returns `{ passed, failures }`.
   - `commit_fix` - `git add -A && git commit` with a message naming the issue
     key and rule; records the sha in state; skips (returns the recorded sha)
     when the tree is clean and a sha is already recorded (idempotent).
   - `push_and_analyze` - push, then `waitForAnalysis({ revision: sha })`.
   - `quality_gate` - reads the gate, appends it to the task result, returns
     `{ status, failedConditions }`.
   - `finalize_task` - on accept: keep the commit; on retry: `git revert`
     the sha, reset the task to queued with attempts+1; on park: revert and
     mark parked with the reason. Always updates state atomically.

3. `src/crew/workflow.mjs`
   - `taskWorkflow(task, deps)` - `defineWorkflow` with steps:
     `inputStep` -> `toolStep("prepare", "prepare_task")` ->
     `agentStep("fix", fixerAgent())` -> `toolStep("test", "run_tests")` ->
     `toolStep("commit", "commit_fix")` -> `toolStep("analyze", "push_and_analyze")` ->
     `toolStep("gate", "quality_gate")` -> `agentStep("decide", verifierAgent())` ->
     `toolStep("finalize", "finalize_task")`
   - `createRunner({ deps })` - `OmegaRuntime` with a `ToolRegistry` holding
     the tools, and an `AgentWorkflowRunner` whose `onEvent` is the
     checkpoint saver from `src/lib/state.mjs` (atomic checkpoint + history
     jsonl), so a kill between supersteps loses at most the in-flight step.
   - `runTask({ task, deps, resumeFrom })` - `runner.run(...)` or
     `runner.resume(...)` with the saved checkpoint.

4. `src/crew/supervisor.mjs` - the CLI entry (`npm run crew`):
   - flags: `--hours <n>` (default 6), `--resume`, `--max-tasks <n>`,
     `--dry-run` (one task, fake clock), `--fake` (test mode: injected fake
     deps, no model calls)
   - start: `--resume` loads the latest unfinished run, `restarts + 1`, logs a
     `run.resumed` event; otherwise creates a new run dir
   - loop until deadline: pick next queued task -> `runTask` (resume if the
     task has a saved checkpoint) -> update state -> re-scan SonarQube and
     refill the queue when empty -> idle 60 s when there is nothing to do
   - on SIGINT/SIGTERM: write state, exit cleanly (checkpoint already on disk)
   - end: generate `morning-report.md` (template from state + events, then
     polish with `scribeAgent` if a model is available; template alone must
     always work)

5. `src/crew/report.mjs` - `buildMorningReport({ state, events })` -> markdown
   with: night summary counts, per-task table (issue, rule, status, commit,
   attempts), quality gate history, restarts timeline, needs-attention list.
   `writeMorningReport(runDir)`.

6. Tests in `test/crew/`:
   - `workflow-resume.test.mjs` - THE PULL-THE-PLUG TEST, no model needed:
     fake deps (fake sonar, fake tirion tool that hangs on the SECOND task's
     fix step, fake git). Run the supervisor in a child process, SIGKILL it
     once the fake tirion log shows it is mid-fix, then run again with
     `--resume`. Assert: task 1 finished exactly once (its fake effects are
     recorded once), task 2's finished steps did not repeat (prepare and
     earlier steps run once), and the resumed run completes both tasks. Follow
     the crash/resume pattern of Omega cookbook 39.
   - `report.test.mjs` - the report lists done/parked tasks, restarts and the
     gate history from a fixture state.
   - `state-machine.test.mjs` - queued -> fixing -> ... -> done and
     retry-after-red-gate -> parked paths, with fake tools.

All tests must pass with `npm test`. Do not touch `src/target`, `src/lib` or
`runs/` fixtures. No linters or formatters. Edit files directly; do not ask
questions. Run `npm test` at the end and report the result.
