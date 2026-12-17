# Night Shift Crew

An overnight crew of AI agents that pays down tech debt in this repository while you sleep.
Built for the [WeMakeDevs Night Shift](https://www.wemakedevs.org/hackathons/nightshift) hackathon (Dec 17-23, 2026) with **Tirion** by Sonar and **Omega** by Future AGI.

The chore: **triaging and fixing SonarQube Cloud issues**. The crew reads the issue list, hands each fix to Tirion, runs the tests, pushes, waits for SonarQube's analysis of that exact commit, reads the quality gate, and only keeps the fix when the gate passes.

- Repository: https://github.com/Khushi1310-nayak/nightshift-crew
- SonarQube Cloud project: https://sonarcloud.io/project/overview?id=Khushi1310-nayak_nightshift-crew

## The crew

| Agent | Role |
| --- | --- |
| **Scout** | Ranks open SonarQube issues into a safe overnight queue |
| **Fixer** | Turns one issue into a precise prompt and runs `tirion --prompt` (the only way code changes) |
| **Verifier** | Judges tests + quality gate, decides accept / retry / park |
| **Scribe** | Writes the morning handover report |

Each task is an Omega workflow: `prepare -> fix -> test -> commit -> analyze -> gate -> decide -> finalize`.
Every superstep boundary writes a checkpoint to disk, so a killed process resumes with `runner.resume` and never repeats a finished step. Tools are idempotent through artifacts on disk (issue JSON, Tirion log, recorded commit sha, recorded analysis revision), so a step that was in flight when the process died is re-verified instead of blindly redone.

## Requirements

- Node.js 22.18 or later
- Tirion (`tirion` on PATH, or `TIRION_BIN`)
- An OpenRouter API key (free models work) and the `OPENROUTER_API_KEY` environment variable
- A SonarQube Cloud project with automatic analysis on (free for public repos), plus a user token

## Setup

```bash
npm install
cp .env.example .env    # then fill in the values
```

`.env`:

```
OPENROUTER_API_KEY=sk-or-...
SONAR_TOKEN=...                      # SonarQube Cloud > My Account > Access tokens
SONAR_PROJECT_KEY=<org>_nightshift-crew
SONAR_ORGANIZATION=<org key>
SONAR_HOST_URL=https://sonarcloud.io
```

Optional: `CREW_MODEL` (default `openrouter:z-ai/glm-5.3:free`), `TIRION_BIN`, `CREW_RUNS_DIR`.

## Run a night shift

```bash
npm run crew -- --hours 6        # start the shift (runs until the deadline)
npm run crew:resume             # after a crash or a pulled plug: resume the last run
npm run crew -- --max-tasks 1    # a single task, for a quick check
```

The crew needs no interaction once started. To run it detached overnight on Windows:

```powershell
Start-Process node -ArgumentList "src/crew/supervisor.mjs --hours 6" -WindowStyle Hidden -RedirectStandardOutput "runs\shift.out.log" -RedirectStandardError "runs\shift.err.log"
```

## Pull-the-plug test

The shift is crash-safe by design and proven by an automated test:

```bash
node --test test/crew/workflow-resume.test.mjs
```

It runs the whole supervisor in offline mode (`--fake`, a scripted model, no network), kills the process with `SIGKILL` in the middle of a task, restarts it with `--resume`, and asserts that finished tasks and finished steps of the interrupted task never ran twice - only the in-flight step re-ran, exactly once.

To do it by hand on the real shift: start the shift, close the terminal (or kill the process) mid-task, run `npm run crew:resume`. The log shows the restored superstep and the skipped work.

## The run folder

Every run is kept in `runs/<runId>/` (committed as evidence):

```
state.json        queue, statuses, commit shas (atomic writes)
checkpoint.json   per task: last Omega workflow checkpoint (atomic)
checkpoints.jsonl checkpoint history
events.jsonl      timestamped event log
tirion/           full headless Tirion transcript per task
tasks/            issue JSON, test output, gate JSON per task
morning-report.md handover: fixed, parked, gate history, restarts, needs-you
```

## Testing

```bash
npm test
```

62 tests: the demo app's domain tests, the infrastructure modules (state, SonarQube client, Tirion runner, git helpers) and the crew (checkpointed resume, report).

## Built with Tirion

Every source file was written in headless Tirion sessions against this repo; the sessions are listed in [docs/tirion-build-log.md](docs/tirion-build-log.md) (inspect them locally with `tirion sessions`). Tirion is also the crew's only code-changing tool at night.

## Design docs

- [docs/plan.md](docs/plan.md) - the original build plan
- [docs/crew-design.md](docs/crew-design.md) - durability model, roles, why verification is push-based
- [docs/demo-storyboard.md](docs/demo-storyboard.md) - the 3-minute demo outline

## Notes and limits

- Sonar Vortex (Tirion's built-in SonarQube analysis) requires a paid Vortex subscription, so this free-plan project connects Tirion to SonarQube through the hosted SonarQube MCP Server instead; the crew enforces the quality gate itself via the SonarQube API.
- OpenRouter free models are limited to 50 requests/day; the crew retries with backoff and keeps its queue on disk, so a capped night continues where it stopped.
- The demo app (`src/target/`) intentionally contains code-quality issues for the crew to fix.
