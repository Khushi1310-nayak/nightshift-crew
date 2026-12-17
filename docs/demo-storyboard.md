# Demo video storyboard (max 3:00)

What judges must see: Tirion building the project, SonarQube checks, the agents
at work overnight, the morning report, and the pull-the-plug recovery.

| Time | Scene | Show |
| --- | --- | --- |
| 0:00-0:15 | Hook | Red quality gate on SonarQube Cloud, terminal closed for the night. Caption: "4 agents. 6 hours. Nobody watching." |
| 0:15-0:45 | Built with Tirion | `tirion sessions` listing our build sessions, one `tirion --prompt` call editing a file, SonarQube MCP tools in the session footer, `docs/tirion-build-log.md`. |
| 0:45-1:10 | The crew | One slide: Scout -> Fixer -> Verifier -> Scribe, the workflow's checkpoint saver, `runs/<runId>/` layout. |
| 1:10-1:55 | The night shift | Start the detached run, then time-lapse of `events.jsonl` scrolling. Zoom on one task: SonarQube issue -> Tirion fixes -> `npm test` green -> commit -> push -> analysis -> quality gate OK -> task done. |
| 1:55-2:30 | Pull the plug | Kill the terminal mid-fix (`SIGKILL`). Restart `--resume`. Show the log: checkpoint superstep N restored, finished tasks skipped, in-flight step re-verified, no repeated work. Point at `state.json` before/after. |
| 2:30-2:55 | Morning report | Open `runs/<runId>/morning-report.md`: fixed, parked, gate history, restarts, needs-you. |
| 2:55-3:00 | Close | Repo URL + SonarQube project link on screen. |

Recording tips:
- Record terminal + browser side by side at 1080p, then speed up the boring waits.
- Keep the pull-the-plug section in real time, unedited, so the recovery is believable.
- Read the morning report out loud for 15 seconds - it is a judged bonus.
