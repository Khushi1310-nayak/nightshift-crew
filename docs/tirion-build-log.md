# Tirion build log

Evidence of the Tirion sessions that built this project. Session ids can be
inspected locally with `tirion sessions`.

| Date | Session | What it built | Notes |
| --- | --- | --- | --- |
| 2026-12-17 | sess_34ee1e5620615459 | `src/target/*` order-desk demo app + `test/target/*` (28 tests) | Model z-ai/glm-5.3:free via OpenRouter. Hit upstream 429 near the end; 5 test import paths repaired by hand afterwards. 28/28 tests pass. |
| 2026-12-17 | sess_cc63e546f05a6b6e | `src/lib/*` (state, sonar, tirion, gitops) + `test/lib/*` (32 tests) | Started on glm-5.3:free, resumed on nemotron-3-ultra:free after 429s; ran out of the daily free quota at the end. 2 bugs repaired by hand (TIRION_BIN lookup, script spawning). 32/32 tests pass. |
