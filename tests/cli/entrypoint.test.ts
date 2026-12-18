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

  function setup(cwd: string, home: string, args: string[], protectedCwd = false) {
    const permission = protectedCwd
      ? ["--experimental-permission", "--allow-fs-read=*", "--allow-fs-write=" + home] : [];
    const interactive = protectedCwd && !args.includes("--local");
    const flags = interactive || args[0] === "provider" ? [] : ["-y"];
    return spawnSync(process.execPath, [...permission, path.join(temp, "bin/jev-dev.js"), ...args, ...flags], {
      cwd, encoding: "utf8", timeout: 15_000, input: interactive ? "\n" : "",
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home,
        TMPDIR: temp, TEMP: temp, TMP: temp, APPDATA: path.join(home, "roaming"), CODEX_HOME: path.join(home, ".codex") },
    });
  }

  it.runIf(process.platform === "win32")("runs global setup from real System32 and rejects --local before writing", () => {
    const system = path.join(process.env.SystemRoot!, "System32");
    const home = fs.mkdtempSync(path.join(temp, "system32-home-"));
    fs.mkdirSync(path.join(home, ".codex"));
    const global = setup(system, home, ["setup", "--provider", "typesafe"], true);
    expect(global.status, global.stderr).toBe(0);
    expect(global.stdout).toContain("Paste your TYPESAFE_API_KEY");
    expect(global.stdout).toContain("Codex Stop hook registered");
    const config = path.join(home, ".jev-dev/config.json");
    const saved = fs.readFileSync(config, "utf8");
    expect(JSON.parse(saved)).toMatchObject({ provider: "typesafe", model: "jev-1.16.0" });
    const local = setup(system, home, ["setup", "--local", "--provider", "offline"], true);
    expect(local.status).toBe(1);
    expect(local.stderr).toContain("Choose a project directory");
    expect(local.stderr).not.toMatch(/EPERM|ERR_ACCESS_DENIED|node:fs/);
    expect(fs.readFileSync(config, "utf8")).toBe(saved);
  }, 35000);

  it("isolates global setup and provider switches from project files and dotenv overrides", () => {
    const home = fs.mkdtempSync(path.join(temp, "global-home-"));
    const project = fs.mkdtempSync(path.join(temp, "global-cwd-"));
    fs.mkdirSync(path.join(home, ".jev-dev"));
    const version = JSON.parse(fs.readFileSync(path.join(temp, "package.json"), "utf8")).version;
    fs.writeFileSync(path.join(home, ".jev-dev/update-check.json"), JSON.stringify({ lastChecked: Date.now(), latestVersion: version }));
    const env = "TYPESAFE_DEFAULT_MODEL=jev-1.14.0\nOPENROUTER_API_KEY=project-only\nCODEX_HOME=.\n";
    fs.writeFileSync(path.join(project, ".env"), env);
    for (const args of [["setup", "--provider", "typesafe"], ["init"], ["provider", "typesafe"]]) {
      const result = setup(project, home, args);
      expect(result.status, result.stderr).toBe(0);
      const global = fs.readFileSync(path.join(home, ".jev-dev/config.json"), "utf8");
      expect(JSON.parse(global)).toMatchObject({ provider: "typesafe", model: "jev-1.16.0" });
      expect(global).not.toContain("project-only");
      expect(fs.readdirSync(project)).toEqual([".env"]);
      expect(fs.readFileSync(path.join(project, ".env"), "utf8")).toBe(env);
    }
  }, 35000);

  it("limits --local to the project, preserving unrelated settings, comments and rules", () => {
    const home = fs.mkdtempSync(path.join(temp, "local-home-"));
    const project = fs.mkdtempSync(path.join(temp, "project-"));
    const config = path.join(home, ".jev-dev/config.json");
    fs.mkdirSync(path.dirname(config));
    fs.mkdirSync(path.join(home, ".codex"));
    const global = JSON.stringify({ provider: "typesafe", apiKey: "global-only" });
    fs.writeFileSync(config, global);
    const prefix = "# project\r\nexport Other_2=\"a=b\"\r\n";
    fs.writeFileSync(path.join(project, ".env"), prefix + "JEV_PROVIDER=offline\r\n");
    fs.writeFileSync(path.join(project, "CODEX.md"), "keep");
    for (const alias of ["setup", "init"]) {
      const result = setup(project, home, [alias, "--local", "--provider", "typesafe", "--model", "jev-1.14.0"]);
      expect(result.status, result.stderr).toBe(0);
      expect(fs.readFileSync(path.join(project, ".env"), "utf8")).toBe(
        prefix + "JEV_PROVIDER=typesafe\r\nTYPESAFE_DEFAULT_MODEL=jev-1.14.0\r\n");
      expect(fs.readFileSync(config, "utf8")).toBe(global);
      expect(fs.readdirSync(path.join(home, ".codex"))).toEqual([]);
      expect(fs.readFileSync(path.join(project, "CODEX.md"), "utf8")).toBe("keep");
      expect(fs.existsSync(path.join(project, ".github/copilot-instructions.md"))).toBe(true);
      expect(fs.readFileSync(path.join(project, ".gitignore"), "utf8")).toContain("/.env");
    }
  }, 35000);

  it("rejects a linked or Git-tracked .env without modifying the project", () => {
    const home = fs.mkdtempSync(path.join(temp, "protected-home-"));
    const project = fs.mkdtempSync(path.join(temp, "protected-cwd-"));
    const file = path.join(project, ".env");
    const original = path.join(home, "other");
    fs.writeFileSync(original, "keep=1\n");
    fs.linkSync(original, file);
    const args = ["setup", "--local", "--provider", "offline"];
    const linked = setup(project, home, args);
    expect(linked.status).toBe(1);
    expect(fs.readFileSync(original, "utf8")).toBe("keep=1\n");
    expect(fs.readdirSync(project)).toEqual([".env"]);
    fs.unlinkSync(file);
    fs.writeFileSync(file, "keep=1\n");
    for (const git of [["init", "-q"], ["add", "-f", ".env"]]) {
      expect(spawnSync("git", git, { cwd: project }).status).toBe(0);
    }
    const tracked = setup(project, home, args);
    expect(tracked.status).toBe(1);
    expect(tracked.stderr).toContain("tracked by Git");
    expect(fs.readFileSync(file, "utf8")).toBe("keep=1\n");
    expect(fs.existsSync(path.join(project, ".gitignore"))).toBe(false);
  }, 35000);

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
    const status = spawnSync(process.execPath, ["bin/jev-dev.js", "efficiency", "status", "--json"],
      { cwd: pkg, env, encoding: "utf8", timeout: 10000 });
    expect(status.status, status.stderr).toBe(0);
    const report = JSON.parse(status.stdout);
    expect(report.agents).toContainEqual(expect.objectContaining({
      collection: "antigravity-stop", lastStopAt: expect.any(String), lastCollectedAt: expect.any(String),
      lastSample: expect.objectContaining({ source: "antigravity", credits: null, complete: true }),
    }));
    expect(report.platformUsage.rows).toMatchObject([{ tokens: 50, inputTokens: 40, cachedInputTokens: 13, outputTokens: 10 }]);
    expect(report.latestComparison).toBeNull();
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
