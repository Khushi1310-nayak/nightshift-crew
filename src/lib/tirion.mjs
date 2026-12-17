import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

/**
 * Default Tirion binary path on Windows.
 */
function defaultTirionBin() {
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      return join(localAppData, "Programs", "tirion", "tirion.exe");
    }
  }
  return "tirion";
}

/**
 * Check if Tirion binary is available.
 */
export async function tirionAvailable(binPath = defaultTirionBin()) {
  return new Promise((resolve) => {
    const proc = spawn(binPath, ["--version"], { stdio: "ignore" });
    proc.on("error", () => resolve(false));
    proc.on("exit", (code) => resolve(code === 0));
  });
}

/**
 * Parse session ID from Tirion output.
 */
function parseSessionId(output) {
  const match = output.match(/tirion: session (sess_[a-z0-9]+)/);
  return match ? match[1] : null;
}

/**
 * Parse completion line from Tirion output.
 */
function parseCompletion(output) {
  const match = output.match(/tirion: completed .* session (sess_[a-z0-9]+)/);
  return match ? match[1] : null;
}

/**
 * Run Tirion headless with a prompt.
 * @param {Object} opts
 * @param {string} opts.prompt - The prompt to send to Tirion
 * @param {string} [opts.cwd] - Working directory (default: process.cwd())
 * @param {number} [opts.timeoutSec=1200] - Timeout in seconds
 * @param {Object} [opts.env={}] - Additional environment variables
 * @param {string} opts.logPath - Path to write the full transcript
 * @returns {Promise<{exitCode: number, sessionId: string|null, tail: string}>}
 */
export async function runTirion({ prompt, cwd = process.cwd(), timeoutSec = 1200, env = {}, logPath }) {
  const bin = env.TIRION_BIN || process.env.TIRION_BIN || defaultTirionBin();
  // A JavaScript file as TIRION_BIN (used by tests) runs through the current node binary.
  const isScript = /\.(c|m)?js$/i.test(bin);
  const command = isScript ? process.execPath : bin;
  const args = [...(isScript ? [bin] : []), "--prompt", prompt, "--timeout", String(timeoutSec)];

  const childEnv = {
    ...process.env,
    ...env,
  };

  // Ensure log file exists
  await fs.mkdir(join(logPath, ".."), { recursive: true });
  await fs.writeFile(logPath, "", "utf8");

  const header = `=== Tirion run ${new Date().toISOString()} ===\nPrompt:\n${prompt}\n\n--- Output ---\n`;
  await fs.appendFile(logPath, header, "utf8");

  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let sessionId = null;
    let timedOut = false;

    const proc = spawn(command, args, {
      cwd,
      env: childEnv,
      timeout: timeoutSec * 1000,
    });

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      proc.kill("SIGTERM");
    }, timeoutSec * 1000);

    proc.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      // Parse session ID from output as it streams
      if (!sessionId) {
        sessionId = parseSessionId(stdout);
      }
      // Append to log file
      fs.appendFile(logPath, text, "utf8").catch(() => {});
    });

    proc.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr += text;
      fs.appendFile(logPath, text, "utf8").catch(() => {});
    });

    proc.on("error", (err) => {
      clearTimeout(timeoutHandle);
      if (timedOut) return;
      reject(err);
    });

    proc.on("exit", async (code) => {
      clearTimeout(timeoutHandle);
      const combined = stdout + stderr;

      // Parse completion session ID
      const completionSessionId = parseCompletion(combined);
      const finalSessionId = completionSessionId || sessionId;

      // Append footer
      const footer = `\n--- Exit code: ${code} ---\n`;
      await fs.appendFile(logPath, footer, "utf8").catch(() => {});

      resolve({
        exitCode: code ?? -1,
        sessionId: finalSessionId,
        tail: combined.slice(-2000), // last 2000 chars
      });
    });
  });
}