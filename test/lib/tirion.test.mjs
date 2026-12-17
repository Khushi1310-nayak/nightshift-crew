import test from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { runTirion, tirionAvailable } from "../../src/lib/tirion.mjs";

function tempDir() {
  return join(tmpdir(), `tirion-test-${randomUUID()}`);
}

/**
 * Create a fake Tirion binary script that prints session and completion lines.
 */
async function createFakeTirionBin(dir) {
  await fs.mkdir(dir, { recursive: true });
  const binPath = join(dir, "fake-tirion.cjs");
  const script = `const args = process.argv.slice(2);
const promptIndex = args.indexOf('--prompt');
const timeoutIndex = args.indexOf('--timeout');
const prompt = promptIndex >= 0 ? args[promptIndex + 1] : '';
const timeoutSec = timeoutIndex >= 0 ? parseInt(args[timeoutIndex + 1], 10) : 1200;

const sessionId = 'sess_' + Math.random().toString(36).slice(2, 15);
console.log('tirion: session ' + sessionId);
console.log('Processing prompt: ' + prompt.slice(0, 50) + '...');

console.log('tirion: completed successfully model=test-model, session ' + sessionId);
process.exit(0);`;
  await fs.writeFile(binPath, script, "utf8");
  return binPath;
}

test("tirionAvailable returns false for non-existent binary", async () => {
  const available = await tirionAvailable("/nonexistent/path/tirion");
  assert.equal(available, false);
});

test("runTirion spawns fake tirion, captures sessionId, writes log", async () => {
  const testDir = tempDir();
  try {
    const fakeBin = await createFakeTirionBin(testDir);
    const logPath = join(testDir, "tirion.log");

    const result = await runTirion({
      prompt: "Fix the bug in file.js",
      cwd: testDir,
      timeoutSec: 10,
      env: { TIRION_BIN: fakeBin },
      logPath,
    });

    assert.equal(result.exitCode, 0);
    assert.ok(result.sessionId);
    assert.ok(result.sessionId.startsWith("sess_"));

    // Check log file was written
    const logContent = await fs.readFile(logPath, "utf8");
    assert.ok(logContent.includes("tirion: session"));
    assert.ok(logContent.includes("tirion: completed"));
    assert.ok(logContent.includes("Fix the bug"));
  } finally {
    await fs.rm(testDir, { recursive: true, force: true });
  }
});

test("runTirion includes prompt and output in log file", async () => {
  const testDir = tempDir();
  try {
    const fakeBin = await createFakeTirionBin(testDir);
    const logPath = join(testDir, "tirion.log");

    await runTirion({
      prompt: "Test prompt with special chars: <>&\"'",
      cwd: testDir,
      timeoutSec: 10,
      env: { TIRION_BIN: fakeBin },
      logPath,
    });

    const logContent = await fs.readFile(logPath, "utf8");
    assert.ok(logContent.includes("Test prompt with special chars"));
    assert.ok(logContent.includes("tirion: session"));
    assert.ok(logContent.includes("tirion: completed"));
  } finally {
    await fs.rm(testDir, { recursive: true, force: true });
  }
});

test("runTirion returns tail of output", async () => {
  const testDir = tempDir();
  try {
    const fakeBin = await createFakeTirionBin(testDir);
    const logPath = join(testDir, "tirion.log");

    const result = await runTirion({
      prompt: "x".repeat(3000), // long prompt
      cwd: testDir,
      timeoutSec: 10,
      env: { TIRION_BIN: fakeBin },
      logPath,
    });

    assert.ok(result.tail.length > 0);
    assert.ok(result.tail.length <= 2000);
  } finally {
    await fs.rm(testDir, { recursive: true, force: true });
  }
});

test("runTirion passes environment variables to spawned process", async () => {
  const testDir = tempDir();
  try {
    await fs.mkdir(testDir, { recursive: true });
    // Create a fake tirion that echoes back an env var
    const binPath = join(testDir, "fake-tirion-env.cjs");
    const script = `const sessionId = 'sess_env_test';
console.log('tirion: session ' + sessionId);
console.log('CUSTOM_VAR=' + process.env.CUSTOM_VAR);
console.log('tirion: completed model=test, session ' + sessionId);
process.exit(0);`;
    await fs.writeFile(binPath, script, "utf8");
    const logPath = join(testDir, "tirion.log");

    const result = await runTirion({
      prompt: "test",
      cwd: testDir,
      timeoutSec: 10,
      env: { TIRION_BIN: binPath, CUSTOM_VAR: "hello-from-env" },
      logPath,
    });

    assert.equal(result.exitCode, 0);
    const logContent = await fs.readFile(logPath, "utf8");
    assert.ok(logContent.includes("CUSTOM_VAR=hello-from-env"));
  } finally {
    await fs.rm(testDir, { recursive: true, force: true });
  }
});