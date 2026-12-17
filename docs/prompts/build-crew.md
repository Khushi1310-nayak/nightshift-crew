# Tirion session prompts

Each section is one headless Tirion session. Committed transcripts are kept in
`docs/tirion-build-log.md` (session ids + what it built).

## Session B - infrastructure modules

Build the infrastructure modules for the night crew in this Node.js project
(ESM, no dependencies beyond @future-agi/omega-core which is installed).
Read docs/crew-design.md first, and read the installed Omega packages under
node_modules/@future-agi/ to match their real API.

Create exactly these files:

1. `src/lib/state.mjs`
   - `newRunId(now)` -> ISO timestamp string safe for folder names
   - `createRun(rootDir, { now })` -> creates `runs/<runId>/` with `state.json`,
     `events.jsonl`; returns run dir + initial state
   - state shape: `{ runId, startedAt, deadlineAt, phase, queue: [], currentTaskId,
     stats: { done, parked, failed, modelCalls }, restarts: 0 }`
   - `readState(runDir)` / `writeStateAtomic(runDir, state)` - write tmp then rename
   - `appendEvent(runDir, event)` - adds `ts: new Date().toISOString()` and appends
     one JSON line to events.jsonl
   - `listRuns(rootDir)` - newest first
   - `latestRun(rootDir)`

2. `src/lib/sonar.mjs`
   - `sonarClient({ hostUrl, token, projectKey, organization, fetchImpl })`
   - `.listIssues({ pageSize = 100 })` -> normalized `{ key, rule, type, severity,
     component, line, message }[]` (paginate with p/ps, statuses=OPEN)
   - `.qualityGate()` -> `{ status, conditions: [{ metric, status, actualValue, errorThreshold }] }`
   - `.lastAnalysis()` -> `{ revision, date }` from /api/project_analyses/search
   - `.waitForAnalysis({ revision, timeoutMs, pollMs })` - polls lastAnalysis
     until revision matches (or timeout -> throw with the last seen revision)
   - `.issueDetails(issueKey)` -> rule + message + component path + line + whole
     file source via /api/sources/lines for that component
   - use only global fetch (Node 22+), basic auth token: empty user, token as
     password, `organization` as query param where the API wants it

3. `src/lib/tirion.mjs`
   - `runTirion({ prompt, cwd, timeoutSec = 1200, env = {}, logPath })`
     -> spawns the tirion binary (`TIRION_BIN` env var or default
     `%LOCALAPPDATA%\\Programs\\tirion\\tirion.exe` on win32), args
     `--prompt <prompt> --timeout <timeoutSec>`, writes stdout+stderr to
     logPath (append with a header), returns `{ exitCode, sessionId, tail }`
   - parse `tirion: session sess_...` and the completion line
     `tirion: completed ... <model>, ... session sess_...` from the output
   - `tirionAvailable()` -> boolean

4. `src/lib/gitops.mjs`
   - `git(cwd, args)` -> `{ code, stdout, stderr }` via child_process
   - `currentSha(cwd)`, `commitAll(cwd, message)` -> sha,
     `revertCommit(cwd, sha)` (git revert --no-edit), `push(cwd)`,
     `hasCommit(cwd, sha)` (git merge-base --is-ancestor)
   - `ensureCleanOrCommit(cwd)` helper

Tests in `test/lib/`:
- state: run creation, atomic write leaves valid JSON, event lines have ts.
- sonar: all API methods against a fake `fetchImpl` (assert URL params/pagination),
  waitForAnalysis resolves when revision appears, throws on timeout.
- tirion: with a fake tirion command (a `.mjs` script that prints the session
  and completion lines, set via TIRION_BIN) - parses sessionId, writes log.
- gitops: temp repo with a commit; commitAll/revertCommit/hasCommit round-trip.

All tests must pass with `npm test`. Do not touch src/target, src/crew or runs/.
No linters, no formatters. Edit files directly, do not ask questions.
