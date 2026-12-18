# Night shift runbook

## Pre-flight (evening)

```powershell
cd $env:USERPROFILE\Desktop\nightshift-crew
git status -sb                # clean tree
npm test                      # all tests green
node -e "process.loadEnvFile('.env'); const k=process.env.OPENROUTER_API_KEY; const r=await (await fetch('https://openrouter.ai/api/v1/key',{headers:{Authorization:'Bearer '+k}})).json(); console.log(r.data.free_model_daily_requests)" --input-type=module
```

Check the SonarQube gate is red (it should be - the crew has work to do):
https://sonarcloud.io/project/overview?id=Khushi1310-nayak_nightshift-crew

## Start the shift (detached - survives closing the terminal)

```powershell
Start-Process node -ArgumentList "src/crew/supervisor.mjs --hours 6.5" `
  -WindowStyle Hidden `
  -RedirectStandardOutput "runs\shift.out.log" `
  -RedirectStandardError "runs\shift.err.log"
```

`6.5` hours gives a 30 minute margin over the required 6.

## Watch it work

```powershell
$run = (Get-ChildItem runs -Directory | Sort-Object Name | Select-Object -Last 1).FullName
Get-Content "$run\events.jsonl" -Wait
```

## Pull-the-plug test (record this for the demo)

1. While a task is mid-fix (the Tirion log is growing):

```powershell
Get-Process node | Where-Object { $_.Path -like '*node.exe*' } | Select-Object Id, StartTime
Stop-Process -Id <the supervisor pid> -Force      # hard kill, like closing the terminal
```

2. Restart:

```powershell
node src/crew/supervisor.mjs --resume
```

3. What to point at on camera: `run.resumed` in the log, `checkpoints.jsonl` shows the
   restored superstep, and the in-progress task continues without re-running finished
   steps (the tirion log shows the earlier completed steps and does not repeat them).

The automated proof of the same thing: `node --test test/crew/workflow-resume.test.mjs`.

## Morning

```powershell
$run = (Get-ChildItem runs -Directory | Sort-Object Name | Select-Object -Last 1).FullName
Get-Content "$run\morning-report.md"
```

Then: check the gate on SonarQube Cloud, record the demo, submit.
