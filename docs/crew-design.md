# Crew design - Night Shift

The crew is a team of Omega agents that burn down SonarQube Cloud issues overnight.
Every code change goes through Tirion, and nothing is committed to `main` unless
SonarQube's analysis of that exact commit passes the quality gate.

## Why push-based verification

- No local Sonar scanner on this machine (no Java runtime), and SonarQube Cloud
  free plan runs **automatic analysis on every push** of the main branch.
- So the Verifier works against the real product: push the fix, wait for the
  analysis of that commit, read the quality gate. If the gate is red, the commit
  is reverted and the task is parked or retried.

## Roles

| Agent | Kind | Work |
| --- | --- | --- |
| **Scout** | agent step | Reads open issues from the SonarQube API, ranks the safe ones, writes the queue. One model call, strict JSON output. |
| **Fixer** | agent step + tool | Composes the Tirion prompt for one issue and calls `tirion_fix`. All edits happen inside Tirion. |
| **Verifier** | tool steps + agent step | Runs tests, commits, pushes, waits for the analysis of that commit, reads the quality gate, decides accept / retry / park. |
| **Scribe** | agent step (once per run) | Writes the morning handover report from the run state and event log. |

## Durability model

- One Omega workflow per task (`defineWorkflow` + `AgentWorkflowRunner`).
- `onEvent` checkpoint saver: every `workflow.checkpointed` event is written
  atomically (tmp file + rename) to `runs/<runId>/checkpoint.json` and appended
  to `checkpoints.jsonl` before the next superstep starts.
- The supervisor also keeps `runs/<runId>/state.json` (queue, statuses, commit
  shas, tirion session ids), written atomically after every transition.
- Restart: `supervisor --resume` reloads state, and for the interrupted task
  calls `runner.resume(workflow, input, { checkpoint })`. Finished steps never
  re-run.
- The step that was in flight at kill time is re-verified against artifacts
  before it runs again:
  - `fix`: if the Tirion log for the task exists and ends with a completion line,
    the fix step is treated as done.
  - `commit`: if the recorded commit sha is already in `git log`, skip.
  - `verify`: idempotent by nature (reads SonarQube state for the sha).

## Task lifecycle

`queued -> fixing -> testing -> committing -> verifying -> done | parked | failed`

- `parked`: needs a human (gate still red after revert, or unsupported rule).
- `failed`: unexpected error, retried once, then parked.
- Max 2 fix attempts per task, then parked with the reason in the report.

## Run layout

```
runs/<runId>/
  state.json          # queue + statuses + shas, atomic writes
  checkpoint.json     # last Omega workflow checkpoint (atomic)
  checkpoints.jsonl   # checkpoint history
  events.jsonl        # timestamped event log, one JSON object per line
  tirion/<taskId>.log # full headless Tirion transcript per task
  morning-report.md   # handover written at the end
```

## Quota discipline (OpenRouter free tier)

OpenRouter free models allow 50 requests/day. Tirion sessions are the heavy
consumers, so the crew:

- makes at most 1-2 Omega agent calls per task,
- retries on 429 with backoff and keeps the queue on disk,
- refills the queue by re-scanning instead of re-planning with a model.

## Environment

`.env` (never committed) holds `OPENROUTER_API_KEY`, `SONAR_TOKEN`,
`SONAR_PROJECT_KEY`, `SONAR_ORGANIZATION`, `SONAR_HOST_URL`.
