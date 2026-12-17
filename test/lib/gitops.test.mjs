import test from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import { join } from "node:path";

import {
  git,
  currentSha,
  commitAll,
  revertCommit,
  push,
  hasCommit,
  ensureCleanOrCommit,
  createTempRepo,
} from "../../src/lib/gitops.mjs";

test("git runs command and returns code, stdout, stderr", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    const result = await git(path, ["status"]);
    assert.equal(result.code, 0);
    assert.ok(result.stdout.includes("On branch"));
  } finally {
    await cleanup();
  }
});

test("currentSha returns the HEAD commit SHA", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    const sha = await currentSha(path);
    assert.ok(/^[a-f0-9]{40}$/.test(sha));
  } finally {
    await cleanup();
  }
});

test("commitAll stages all changes and commits with message", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    const testFile = join(path, "new-file.txt");
    await fs.writeFile(testFile, "new content\n");

    const sha = await commitAll(path, "Add new file");

    assert.ok(/^[a-f0-9]{7,40}$/.test(sha));

    // Verify commit exists
    const { stdout } = await git(path, ["log", "--oneline", "-1"]);
    assert.ok(stdout.includes("Add new file"));
  } finally {
    await cleanup();
  }
});

test("commitAll returns existing SHA when nothing to commit", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    const sha1 = await currentSha(path);
    const sha2 = await commitAll(path, "Empty commit");
    assert.equal(sha1, sha2);
  } finally {
    await cleanup();
  }
});

test("revertCommit reverts a commit by SHA", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    // Create a file and commit it
    const testFile = join(path, "to-revert.txt");
    await fs.writeFile(testFile, "will revert\n");
    const commitSha = await commitAll(path, "Commit to revert");

    // Verify file exists
    assert.ok(await fs.stat(testFile).then(() => true).catch(() => false));

    // Revert the commit
    await revertCommit(path, commitSha);

    // File should be gone (reverted)
    await assert.rejects(fs.stat(testFile), /ENOENT/);
  } finally {
    await cleanup();
  }
});

test("hasCommit returns true when commit is ancestor of HEAD", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    const sha = await currentSha(path);
    const has = await hasCommit(path, sha);
    assert.equal(has, true);
  } finally {
    await cleanup();
  }
});

test("hasCommit returns false for unknown commit", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    const has = await hasCommit(path, "0000000000000000000000000000000000000000");
    assert.equal(has, false);
  } finally {
    await cleanup();
  }
});

test("ensureCleanOrCommit returns clean=true when working tree is clean", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    const result = await ensureCleanOrCommit(path);
    assert.equal(result.clean, true);
    assert.ok(!result.sha);
  } finally {
    await cleanup();
  }
});

test("ensureCleanOrCommit commits changes and returns sha when dirty", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    const testFile = join(path, "dirty.txt");
    await fs.writeFile(testFile, "dirty\n");

    const result = await ensureCleanOrCommit(path, "Auto commit");
    assert.equal(result.clean, false);
    assert.ok(result.sha);
    assert.ok(/^[a-f0-9]{7,40}$/.test(result.sha));
  } finally {
    await cleanup();
  }
});

test("commitAll/revertCommit/hasCommit round-trip", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    // Initial state
    const initialSha = await currentSha(path);

    // Add file and commit
    const file1 = join(path, "file1.txt");
    await fs.writeFile(file1, "content1\n");
    const commit1Sha = await commitAll(path, "Add file1");

    assert.ok(await hasCommit(path, commit1Sha));

    // Add another file and commit
    const file2 = join(path, "file2.txt");
    await fs.writeFile(file2, "content2\n");
    const commit2Sha = await commitAll(path, "Add file2");

    assert.ok(await hasCommit(path, commit2Sha));
    assert.ok(await hasCommit(path, commit1Sha)); // commit1 still ancestor

    // Revert commit2
    await revertCommit(path, commit2Sha);

    // file2 should be gone
    await assert.rejects(fs.stat(file2), /ENOENT/);
    // commit2 is still in history (revert creates a new commit), so hasCommit returns true
    // The key thing is the file is reverted
    assert.ok(await hasCommit(path, commit2Sha));

    // commit1 should still be ancestor
    assert.ok(await hasCommit(path, commit1Sha));
  } finally {
    await cleanup();
  }
});

test("push works (no remote configured, expects error)", async () => {
  const { path, cleanup } = await createTempRepo();
  try {
    // No remote, push should fail
    await assert.rejects(push(path), /git push failed/);
  } finally {
    await cleanup();
  }
});