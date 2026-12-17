import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Repository root (two levels above src/crew). */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Load .env into process.env when it exists (Node 20.12+ loadEnvFile). */
export function loadEnv(root = ROOT) {
  const envFile = join(root, ".env");
  if (existsSync(envFile) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envFile);
  }
}

/** Everything the crew needs from the environment. */
export function crewConfig(env = process.env) {
  return {
    root: ROOT,
    hostUrl: env.SONAR_HOST_URL || "https://sonarcloud.io",
    token: env.SONAR_TOKEN || "",
    projectKey: env.SONAR_PROJECT_KEY || "",
    organization: env.SONAR_ORGANIZATION || "",
    model: env.CREW_MODEL || "openrouter:z-ai/glm-5.3:free",
    runsDir: env.CREW_RUNS_DIR || join(ROOT, "runs"),
  };
}
