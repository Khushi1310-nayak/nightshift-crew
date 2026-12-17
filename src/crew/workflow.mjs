import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  createProviderFromModel,
  defineWorkflow,
  inputStep,
  toolStep
} from "@future-agi/omega-core";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * One Omega workflow per task:
 *   prepare -> fix (Tirion) -> test -> commit -> analyze -> gate -> decide -> finalize
 *
 * Every superstep boundary writes a checkpoint to disk (atomic tmp+rename), so
 * a killed process resumes with `runner.resume` and never repeats a finished
 * step. The step that was in flight re-runs, and its tool is idempotent.
 */

export function checkpointFile(runDir, taskId) {
  return join(runDir, "checkpoints", `${taskId}.json`);
}

export function readCheckpoint(runDir, taskId) {
  const file = checkpointFile(runDir, taskId);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8"));
}

/** onEvent saver: write-through checkpoint per superstep, plus history. */
export function checkpointSaver(runDir, taskId) {
  return (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    const dir = join(runDir, "checkpoints");
    mkdirSync(dir, { recursive: true });
    const file = checkpointFile(runDir, taskId);
    writeFileSync(`${file}.tmp`, JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
    renameSync(`${file}.tmp`, file);
    appendFileSync(
      join(runDir, "checkpoints.jsonl"),
      `${JSON.stringify({ ts: new Date().toISOString(), taskId, phase: event.checkpoint.phase, superstep: event.checkpoint.superstep, next: event.checkpoint.nextNodeIds })}\n`
    );
  };
}

/** The task graph. */
export function taskWorkflow(task, deps) {
  return defineWorkflow({
    id: `nightshift-${task.taskId}`,
    name: `Fix ${task.issueKey}`,
    steps: [
      inputStep(),
      toolStep("prepare", "prepare_task", { arguments: { taskId: "{{input.taskId}}" } }),
      agentStep("fix", deps.agents.fixer, {
        input: "Task id: {{input.taskId}}\nSonarQube issue to fix (JSON):\n{{nodes.prepare.content}}\n\nRepository root: {{input.root}}"
      }),
      toolStep("test", "run_tests", { arguments: { taskId: "{{input.taskId}}" } }),
      toolStep("commit", "commit_fix", { arguments: { taskId: "{{input.taskId}}", issueKey: "{{input.issueKey}}" } }),
      toolStep("analyze", "push_and_analyze", { arguments: { taskId: "{{input.taskId}}" } }),
      toolStep("gate", "quality_gate", { arguments: { taskId: "{{input.taskId}}" } }),
      agentStep("decide", deps.agents.verifier, {
        input:
          "Task {{input.taskId}} result:\n- tirion: {{nodes.fix.content}}\n- tests: {{nodes.test.content}}\n- commit: {{nodes.commit.content}}\n" +
          "- analysis: {{nodes.analyze.content}}\n- quality gate: {{nodes.gate.content}}\nDecide accept / retry / park."
      }),
      toolStep("finalize", "finalize_task", {
        arguments: { taskId: "{{input.taskId}}", decision: "{{nodes.decide.content}}" }
      })
    ]
  }).workflow;
}

/** Runner with our tools, agents and the checkpoint saver for this task. */
export function createRunner({ deps, taskId }) {
  const providers = new ProviderRegistry().register(deps.provider);
  const tools = new ToolRegistry();
  for (const definition of deps.toolList) tools.register(definition);
  const runtime = new OmegaRuntime({ tools, providers });
  return new AgentWorkflowRunner({
    runtime,
    agents: [deps.agents.fixer, deps.agents.verifier],
    onEvent: checkpointSaver(deps.runDir, taskId)
  });
}

/** Run or resume the task workflow. */
export async function runTask({ task, deps }) {
  const workflow = taskWorkflow(task, deps);
  const runner = createRunner({ deps, taskId: task.taskId });
  const input = { input: { taskId: task.taskId, issueKey: task.issueKey, root: deps.root } };
  const saved = readCheckpoint(deps.runDir, task.taskId);
  if (saved) {
    deps.appendEvent({ kind: "task.resume", taskId: task.taskId, detail: `from superstep ${saved.checkpoint.superstep} of ${saved.checkpoint.phase}` });
    return runner.resume(workflow, input, { checkpoint: saved.checkpoint });
  }
  return runner.run(workflow, input);
}
