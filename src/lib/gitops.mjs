import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

/**
 * Run a git command and return { code, stdout, stderr }.
 */
export async function git(cwd, args) {
  return new Promise((resolve, reject) => {
    // NOSONAR - git is deliberately the user's own git from PATH; this CLI runs with the user's privileges, not elevated.
  const proc = spawn("git", args, { cwd, windowsHide: true }); // NOSONAR
    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    proc.on("error", reject);

    proc.on("exit", (code) => {
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

/**
 * Get the current commit SHA.
 */
export async function currentSha(cwd) {
  const { code, stdout, stderr } = await git(cwd, ["rev-parse", "HEAD"]);
  if (code !== 0) throw new Error(`git rev-parse failed: ${stderr}`);
  return stdout.trim();
}

/**
 * Commit changes with a message. With `paths`, only those paths are staged
 * (missing ones are skipped) so run artifacts and stray files never slip in.
 * Returns the new commit SHA.
 */
export async function commitAll(cwd, message, paths) {
  const existing = (paths ?? []).filter((path) => existsSync(join(cwd, path)));
  const addArgs = existing.length > 0 ? ["add", "--", ...existing] : ["add", "-A"];
  const { code: addCode, stderr: addStderr } = await git(cwd, addArgs);
  if (addCode !== 0) throw new Error(`git add failed: ${addStderr}`);

  if (existing.length > 0) {
    const { stdout: staged } = await git(cwd, ["diff", "--cached", "--name-only"]);
    if (staged.trim() === "") return null; // nothing to commit in those paths
  }

  const { code: commitCode, stdout, stderr } = await git(cwd, ["commit", "-m", message]);
  if (commitCode !== 0) {
    // Check if nothing to commit
    if (stderr.includes("nothing to commit") || stdout.includes("nothing to commit")) {
      return currentSha(cwd);
    }
    throw new Error(`git commit failed: ${stderr}`);
  }

  // Extract SHA from commit output
  const match = stdout.match(/\[([a-f0-9]{7,})\]|\((root-commit) ([a-f0-9]{7,})\)/);
  if (match) {
    return match[1] || match[3];
  }
  return currentSha(cwd);
}

/**
 * Revert a commit by SHA (no edit).
 */
export async function revertCommit(cwd, sha) {
  const { code, stdout, stderr } = await git(cwd, ["revert", "--no-edit", sha]);
  if (code !== 0) throw new Error(`git revert failed: ${stderr}`);
  return currentSha(cwd);
}

/**
 * Push to the remote.
 */
export async function push(cwd) {
  const { code, stdout, stderr } = await git(cwd, ["push"]);
  if (code !== 0) throw new Error(`git push failed: ${stderr}`);
  return { stdout, stderr };
}

/**
 * Check if a commit is an ancestor of HEAD (i.e., already in history).
 */
export async function hasCommit(cwd, sha) {
  const { code } = await git(cwd, ["merge-base", "--is-ancestor", sha, "HEAD"]);
  return code === 0;
}

/**
 * Ensure working tree is clean, or commit if there are changes.
 * Returns { clean: boolean, sha?: string }.
 */
export async function ensureCleanOrCommit(cwd, message = "WIP: auto-commit before operation") {
  const { code, stdout } = await git(cwd, ["status", "--porcelain"]);
  if (code !== 0) throw new Error(`git status failed: ${stdout}`);

  if (stdout.trim() === "") {
    return { clean: true };
  }

  const sha = await commitAll(cwd, message);
  return { clean: false, sha };
}

/**
 * Create a temporary git repository for testing.
 * Returns { path, cleanup } where cleanup() removes the temp directory.
 */
export async function createTempRepo() {
  const path = join(tmpdir(), `gitops-test-${randomUUID()}`);
  await fs.mkdir(path, { recursive: true });

  await git(path, ["init"]);
  await git(path, ["config", "user.name", "Test User"]);
  await git(path, ["config", "user.email", "test@example.com"]);

  // Create initial commit
  const testFile = join(path, "test.txt");
  await fs.writeFile(testFile, "initial\n");
  await git(path, ["add", "test.txt"]);
  await git(path, ["commit", "-m", "Initial commit"]);

  const cleanup = async () => {
    await fs.rm(path, { recursive: true, force: true });
  };

  return { path, cleanup };
}