import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

// Set this before importing the harness. CLI children inherit the isolated log too.
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "jev-test-telemetry-"));
const isolated: Record<string, string | undefined> = {
  JEV_TELEMETRY_FILE: path.join(directory, "events.jsonl"),
  JEV_CONFIG_FILE: path.join(directory, "config.json"),
  JEV_MEASUREMENT_DIR: path.join(directory, "measurements"),
  JEV_MEASUREMENT_RUN_ID: undefined,
  JEV_CODEX_USAGE: undefined,
  TYPESAFE_API_KEY: undefined, JEV_API_KEY: undefined, OPENROUTER_API_KEY: undefined,
  AI_GATEWAY_API_KEY: undefined, VERCEL_AI_GATEWAY_KEY: undefined, VERCEL_OIDC_TOKEN: undefined,
};
const original = new Map<string, string | undefined>();
for (const [name, value] of Object.entries(isolated)) {
  original.set(name, process.env[name]);
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

afterAll(() => {
  for (const [name, value] of original) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
});
