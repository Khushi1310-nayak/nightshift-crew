# Submission checklist

Required by the hackathon (due Wed Dec 23, 11:59 PM IST):

- [x] Public GitHub repo, started during the hackathon: https://github.com/Khushi1310-nayak/nightshift-crew
- [x] README explains what the agents do and how to run them
- [x] Repo connected to SonarQube Cloud: https://sonarcloud.io/project/overview?id=Khushi1310-nayak_nightshift-crew
- [ ] Quality gate passing on main  *(after the night shift fixes the seeded issues)*
- [ ] Run log of a 6+ hour unattended run in `runs/`  *(tomorrow night)*
- [ ] Demo video, 3 minutes or less  *(after the run; storyboard in docs/demo-storyboard.md)*
- [ ] Feedback form on Tirion and Omega  *(drafted in docs/feedback.md)*
- [ ] Submitted on the WeMakeDevs project page
- [ ] Starred Omega on GitHub (HomeView draw) - done by you in the browser
- [ ] Optional bonus: X + LinkedIn posts for the Keychron prize

## Open decisions before the night shift

- OpenRouter free rate limit: 50 requests/day per account. The shift is designed to survive
  the cap (backoff + durable queue), but more budget = more fixed issues.
- The real 6-hour run must stay inside the hackathon window and needs this machine awake.
- Windows: keep the run detached (`Start-Process ... -WindowStyle Hidden`) so closing the
  terminal is exactly the pull-the-plug test, not a stop.

## The morning after

1. Read `runs/<runId>/morning-report.md`.
2. Check the gate on SonarQube Cloud.
3. Record the demo (storyboard).
4. Fill the feedback form, submit everything.
