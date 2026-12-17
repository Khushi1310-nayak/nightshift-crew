/**
 * Morning handover report: always generated from the run state and event log
 * with a plain template, so it works with no model left to call.
 */

const fmtTime = (iso) => (iso ? iso.slice(11, 19) : "-");

/** @param {{ state: object, events: object[] }} run @returns {string} */
export function buildMorningReport({ state, events }) {
  const tasks = state.queue ?? [];
  const byStatus = (status) => tasks.filter((t) => t.status === status);
  const done = byStatus("done");
  const parked = byStatus("parked");
  const failed = byStatus("failed");
  const open = tasks.filter((t) => ["queued", "fixing", "testing", "committing", "verifying"].includes(t.status));

  const gates = events.filter((e) => e.kind === "gate.checked");
  const lastGate = gates.at(-1);
  const restarts = events.filter((e) => e.kind === "run.resumed");

  const lines = [];
  lines.push(`# Morning report - ${state.runId}`);
  lines.push("");
  lines.push(`Good morning. While you slept the crew worked ${tasks.length} issues: **${done.length} fixed**, ${parked.length} parked, ${failed.length} failed, ${open.length} still open.`);
  lines.push("");
  lines.push(`- Started: ${state.startedAt}`);
  lines.push(`- Deadline: ${state.deadlineAt}`);
  lines.push(`- Restarts (pull-the-plug): ${state.restarts ?? 0}${restarts.length ? ` (last at ${fmtTime(restarts.at(-1)?.ts)} UTC)` : ""}`);
  lines.push(`- Quality gate at the end: **${lastGate?.status ?? "not checked"}**`);
  lines.push("");
  lines.push("## Fixed");
  if (done.length === 0) lines.push("- nothing yet");
  for (const task of done) {
    lines.push(`- \`${task.issueKey}\` ${task.rule} - ${task.summary ?? "fixed"} (commit ${task.commitSha?.slice(0, 8) ?? "?"})`);
  }
  lines.push("");
  lines.push("## Needs you");
  if (parked.length + failed.length === 0) lines.push("- nothing - all clear");
  for (const task of [...parked, ...failed]) {
    lines.push(`- \`${task.issueKey}\` ${task.rule}: ${task.reason ?? "unknown reason"} (attempts: ${task.attempts ?? 1})`);
  }
  lines.push("");
  lines.push("## Still open");
  if (open.length === 0) lines.push("- none");
  for (const task of open) lines.push(`- \`${task.issueKey}\` ${task.rule} - ${task.status}`);
  lines.push("");
  lines.push("## Timeline");
  const timeline = events.filter((e) => ["run.started", "run.resumed", "task.picked", "task.accepted", "task.retried", "task.parked", "gate.checked", "crew.idle", "run.finished"].includes(e.kind)).slice(-40);
  for (const event of timeline) {
    lines.push(`- ${fmtTime(event.ts)} ${event.kind}${event.taskId ? ` ${event.taskId}` : ""}${event.detail ? ` - ${event.detail}` : ""}`);
  }
  lines.push("");
  return lines.join("\n");
}
