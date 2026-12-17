# Feedback on Tirion and Omega (draft for the hackathon form)

## Tirion

What worked:
- Windows PowerShell installer: one command, verified signature, both apps installed.
- `tirion auth set <provider> --value` + a `[model_profiles.*]` / `[roles]` block in
  `user-settings.toml` got OpenRouter running without the TUI.
- `tirion --prompt` is a solid headless primitive: streaming tool log, session id,
  machine-readable completion line, `--timeout`, model overrides per run.
- `tirion mcp add --bearer-token-env-var` connected the hosted SonarQube MCP server
  (19 tools) without storing the token in settings.
- `tirion config validate` caught nothing because the config was right - nice.
- Resuming a session on a different model (`--resume ... --build-base-model`) works.

What broke or was missing:
- Vortex is gated behind a paid SonarQube Cloud plan, so the hackathon's `/config vortex`
  path is unavailable on a free plan; `tirion vortex setup` failed with "Vortex is not
  enabled for the organization". The error is clear, but the docs could say up front that
  a subscription is required.
- A `TIRION_BIN`-style override for the binary in headless mode is not documented;
  scripting around the CLI benefits from it.
- The upstream free-model rate limit ended two build sessions mid-edit; the retry loop
  (8 attempts, ~5 min) is good but the session then exits "failed" while files are
  half-written. A `--continue-on-quota` or clearer partial-work summary would help.

## Omega

What worked:
- Workflow checkpoints + `runner.resume` are exactly right for crash recovery: a
  SIGKILL between supersteps loses nothing, and the integration test proves it.
- The cookbook (39 crash-safe workflow, 52 supervising CLI subagents) is excellent -
  recipes 39 and 52 shaped this project's whole durability design.
- `functionModel` / scripted models make offline tests of full workflows possible.
- Atomic checkpoint pattern from the docs (tmp + rename) adopted as-is.

What broke or was missing:
- On Windows, the `omega` shim is a PowerShell script and the default execution policy
  blocks it (`omega.ps1 cannot be loaded`); `omega.cmd` works. The docs could mention it.
- `omega login openrouter --api-key` is rejected - the flag is `--key` - while `--help`
  shows `--api-key`. Small but confusing.
- The default 64-superstep cap and the tool-journal warning (OMEGA_WORKFLOW_TOOL_JOURNAL_ABSENT)
  are documented, but a one-line "what to do" hint in the warning would save a doc trip.
