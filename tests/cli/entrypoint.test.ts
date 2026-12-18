import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));
let temp: string;

function run(args: string[]) {
  return spawnSync(process.execPath, args, {
    cwd: temp,
    env: { ...process.env, NODE_OPTIONS: "", HOME: temp, USERPROFILE: temp },
    encoding: "utf8",
    timeout: 15_000,
  });
}

describe("CLI entry points", () => {
  beforeAll(() => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), "jev cli entry "));
    fs.copyFileSync(path.join(root, "package.json"), path.join(temp, "package.json"));
    fs.mkdirSync(path.join(temp, "bin"));
    fs.copyFileSync(path.join(root, "bin/jev-dev.js"), path.join(temp, "bin/jev-dev.js"));
    fs.symlinkSync(path.join(root, "node_modules"), path.join(temp, "node_modules"), "junction");
    const build = spawnSync(process.execPath, [
      path.join(root, "node_modules/typescript/bin/tsc"),
      "--project", path.join(root, "tsconfig.json"),
      "--outDir", path.join(temp, "dist"),
    ], { encoding: "utf8", timeout: 30_000 });
    expect(build.status, build.error?.message ?? build.stdout + build.stderr).toBe(0);
  }, 35_000);

  afterAll(() => { if (temp) fs.rmSync(temp, { recursive: true, force: true }); });

  function expectHelp(args: string[]) {
    const result = run([...args, "--help"]);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout.match(/^Usage: jev-dev\b/gm) ?? []).toHaveLength(1);
  }

  it("consumes hook stdin without printing or persisting private payload fields", () => {
    const telemetry = path.join(temp, "observations.jsonl");
    const capture = (input: string) => spawnSync(process.execPath, ["bin/jev-dev.js", "efficiency", "capture", "--platform", "Trae"], {
      cwd: temp, env: { ...process.env, JEV_TELEMETRY_FILE: telemetry }, input, encoding: "utf8", timeout: 15000,
    });
    const result = capture(JSON.stringify({ requestId: "PRIVATE-id", provider: "example", format: "normalized",
      usage: { totalTokens: 42 }, prompt: "PRIVATE", credits: { unit: "plan", amount: 0 } }));
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe("{}");
    const saved = fs.readFileSync(telemetry, "utf8");
    expect(saved).not.toContain("PRIVATE");
    expect(JSON.parse(saved)).toMatchObject({ platform: "Trae", type: "agent_usage",
      agentUsage: { usage: { totalTokens: 42 }, credits: { amount: 0 } } });
    const invalid = capture("PRIVATE-invalid");
    expect(invalid.status).toBe(1);
    expect(invalid.stderr).not.toContain("PRIVATE");
    expect(fs.readFileSync(telemetry, "utf8")).toBe(saved);
  });

  it("prints help once through the package binary and the compiled entry", () => {
    expectHelp(["bin/jev-dev.js"]);
    expectHelp(["dist/cli/index.js"]);
  });

  it("scopes automatic npm setup to the global package and invokes the registered Antigravity hook", () => {
    const prefix = path.join(temp, "global");
    const pkg = path.join(prefix, process.platform === "win32" ? "" : "lib", "node_modules", "jev-dev-harness");
    const home = path.join(temp, "isolated");
    const config = path.join(home, ".gemini", "config");
    fs.mkdirSync(config, { recursive: true });
    fs.writeFileSync(path.join(config, "mcp_config.json"), JSON.stringify({ mcpServers: {
      "jev-dev": { command: "jev-mcp" },
    } }));
    fs.mkdirSync(pkg, { recursive: true });
    fs.copyFileSync(path.join(temp, "package.json"), path.join(pkg, "package.json"));
    fs.cpSync(path.join(temp, "dist"), path.join(pkg, "dist"), { recursive: true });
    fs.cpSync(path.join(root, "bin"), path.join(pkg, "bin"), { recursive: true });
    const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, USERPROFILE: home, HOME: home, APPDATA: path.join(home, "app"),
      CODEX_HOME: path.join(home, ".codex"), CI: "", JEV_AUTO_CONFIGURE_USAGE: "",
      npm_config_global_prefix: prefix, JEV_TELEMETRY_FILE: path.join(home, "usage.jsonl") };
    const install = (global: string) => {
      const result = spawnSync(process.execPath, ["bin/postinstall.js"], { cwd: pkg, encoding: "utf8",
        env: { ...env, npm_config_global: global }, timeout: 10000 });
      expect(result.status, result.stderr).toBe(0);
      if (global === "true") expect(result.stdout, result.stderr).toContain("Antigravity Stop hook registered");
    };
    const hooks = path.join(config, "hooks.json");
    install("false");
    expect(fs.existsSync(hooks)).toBe(false);
    install("true");
    install("true");
    const stop = JSON.parse(fs.readFileSync(hooks, "utf8"))["jev-dev-harness-usage"].Stop;
    expect(stop).toHaveLength(1);
    const conversationId = "23456789-1234-1234-1234-123456789abc";
    const logs = path.join(home, ".gemini", "antigravity-cli", "brain", conversationId, ".system_generated", "logs");
    fs.mkdirSync(logs, { recursive: true });
    const transcriptPath = path.join(logs, "transcript.jsonl");
    fs.writeFileSync(transcriptPath, [
      { type: "USER_INPUT", source: "USER_EXPLICIT", step_index: 0 },
      { type: "PLANNER_RESPONSE", source: "MODEL", status: "DONE", step_index: 1,
        input_tokens: 27, cache_read_tokens: 13, output_tokens: 10 },
    ].map(row => JSON.stringify(row)).join("\n"));
    const capture = spawnSync(stop[0].command, { cwd: temp, shell: true, env, encoding: "utf8", timeout: 10000,
      input: JSON.stringify({ hookEventName: "Stop", conversationId, transcriptPath, fullyIdle: true,
        terminationReason: "NO_TOOL_CALL" }) });
    expect(capture.status, capture.stderr).toBe(0);
    expect(JSON.parse(capture.stdout)).toEqual({ decision: "allow" });
    expect(JSON.parse(fs.readFileSync(env.JEV_TELEMETRY_FILE, "utf8")).agentUsage.usage.totalTokens).toBe(50);
  }, 30000);

  it.skipIf(process.platform === "win32")("prints help through an npm-style symlink without a .js extension", () => {
    fs.symlinkSync("bin/jev-dev.js", path.join(temp, "jev-dev"));
    expectHelp(["./jev-dev"]);
  });

  it("does not start the CLI when imported from a similarly named script", () => {
    fs.writeFileSync(path.join(temp, "jev-dev.js"), 'import "./dist/cli/index.js";\nconsole.log("imported");\n');
    const result = run(["jev-dev.js"]);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout.trim()).toBe("imported");
  });
});
