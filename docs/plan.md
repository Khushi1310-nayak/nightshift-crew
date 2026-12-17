# Night Shift Crew - build plan

An overnight crew of AI agents that pays down tech debt in this repository while
you sleep. Built with **Tirion** (Sonar's coding agent) and run on **Omega**
(Future AGI's agent framework), for the WeMakeDevs Night Shift hackathon
(Dec 17-23, 2026).

## The chore

Tech-debt burn-down: the crew reads open issues from **SonarQube Cloud**,
fixes them one by one with **Tirion**, verifies each fix with tests + a local
Sonar scan + the quality gate, and only then commits. Nothing lands unless the
gate stays green.

## The crew (Omega agents)

| Role | Job |
| --- | --- |
| **Scout** | Pulls SonarQube issues (web API) + quality gate, ranks them, writes the task queue. Re-scans when the queue empties. |
| **Fixer** | For each task, calls Tirion headless (`tirion --prompt ...`) with the issue context. All code changes go through Tirion. |
| **Verifier** | Runs tests, a local Sonar scan and the quality gate check. Accepts, or hands the findings back to Fixer (max 2 retries, then parks the task). |
| **Scribe** | Appends timestamped events to the run log and writes the morning handover report. |

## Crash safety (pull-the-plug test)

- Each task is an Omega workflow (`defineWorkflow` + `AgentWorkflowRunner`)
  with a checkpoint saver: atomic writes (tmp file + rename), one checkpoint
  per superstep, history in `checkpoints.jsonl`.
- On restart the crew resumes with `runner.resume(...)`: finished steps never
  re-run.
- The step that was in flight at kill time is re-verified against artifacts on
  disk (Tirion diff file, test report, scan report, recorded commit hash)
  before it re-runs - idempotency keys, not hope.
- `runs/<run-id>/` holds `state.json`, `events.jsonl`, task artifacts and the
  final `morning-report.md`. Runs are kept in the repo as evidence.

## The night shift

- A supervisor loop keeps the crew busy for 6+ hours: tasks -> re-scan ->
  more tasks -> idle backoff. Logged start/stop timestamps prove the window.
- Started as a detached process so it survives the terminal closing.

## SonarQube loop

- Project imported on SonarQube Cloud (free for public repos).
- Local scans via the scanner so agents can verify before committing.
- Quality gate checked through the web API; a red gate sends the task back.

## Stack

- Node.js (>= 22.18), ESM JavaScript
- `@future-agi/omega-core`, `@future-agi/omega-sdk`, `@future-agi/omega-memory`
- Tirion CLI (headless `--prompt` mode)
- SonarQube Cloud (Vortex connection for Tirion, web API for the crew)

## Environment

Copy `.env.example` to `.env` and fill in the keys. `.env` is never committed.
