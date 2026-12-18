import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { parse } from "smol-toml";
import { CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createMcpServer } from "../../src/mcp/server.js";
import { configureAgents, syncAgentUsage } from "../../src/cli/agents.js";
import { parseAgentCapture } from "../../src/shared/agent-collection.js";
import { getTelemetrySummary } from "../../src/shared/telemetry.js";
import * as updates from "../../src/shared/update-checker.js";
import { createCli } from "../../src/cli/index.js";
import { efficiencyStatus } from "../../src/cli/usage-status.js";
import { inspectMcpRuntime } from "../../src/shared/version.js";

let home: string;
const file = (name: string) => path.join(home, name);
function write(name: string, data: string | object) {
  fs.mkdirSync(path.dirname(file(name)), { recursive: true });
  fs.writeFileSync(file(name), typeof data === "string" ? data : JSON.stringify(data));
  return file(name);
}
const read = (name: string) => fs.readFileSync(file(name), "utf8");
const json = (name: string) => JSON.parse(read(name));
const toml = "custom codex/config.toml";
const hooks = "custom codex/hooks.json";
const ag = ".gemini/config/mcp_config.json";
const agHooks = ".gemini/config/hooks.json";
const trae = ".trae/mcp.json";
const registration = { command: "node", args: ["jev-mcp.js"], env: { PRIVATE: "test-only", TYPESAFE_DEFAULT_MODEL: "jev-1.14.0" } };
const codex = '[mcp_servers.jev_dev]\ncommand = "node"\n[mcp_servers.jev_dev.env]\nPIN = "test-only" # keep me\n';
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "jev client "));
  vi.spyOn(os, "homedir").mockReturnValue(home);
  vi.stubEnv("APPDATA", file("roaming"));
  vi.stubEnv("CODEX_HOME", file("custom codex"));
  vi.stubEnv("JEV_AUTO_CONFIGURE_USAGE", "");
  vi.stubEnv("JEV_TELEMETRY_FILE", file("events.jsonl"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Network forbidden"); }));
});
afterEach(() => {
  vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
});

describe("Automatic agent registration", () => {
  it("distinguishes enrollment, trust state and delivery offline without changing client files", async () => {
    write(toml, codex);
    write(hooks, { hooks: { Stop: [{ hooks: [{ type: "command", command: "other" }] }] } });
    write(ag, {});
    write(trae, {});
    configureAgents("setup");
    const original = [toml, hooks, ag, agHooks, trae].map(read);
    await createCli().parseAsync(["node", "jev-dev", "efficiency", "status", "--json"]);
    const output = vi.mocked(console.log).mock.calls.at(-1)![0];
    expect(output).not.toContain(home);
    expect(output).not.toContain("test-only");
    expect(JSON.parse(output)).toMatchObject({ agents: [
      { collection: "codex-stop", hookTrust: "review-required", lastStopAt: null, lastCollectedAt: null },
      { collection: "antigravity-stop", lastCollectedAt: null },
      { collection: "jev-only", lastCollectedAt: null },
    ], latestComparison: null, latestContextEstimate: null });
    expect([toml, hooks, ag, agHooks, trae].map(read)).toEqual(original);
    expect(fs.existsSync(file("events.jsonl"))).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    const state = (group: number, value: string) => '\n[hooks.state.' + JSON.stringify(file(hooks) + ":stop:" + group + ":0") + ']\n' + value + '\n';
    const other = original[0] + state(0, 'trusted_hash = "other"');
    write(toml, other);
    expect(efficiencyStatus().agents[0]?.hookTrust).toBe("review-required");
    write(toml, other + state(1, 'trusted_hash = "recorded"'));
    expect(efficiencyStatus().agents[0]?.hookTrust).toBe("approval-recorded");
    write(toml, other + state(1, "enabled = false"));
    expect(efficiencyStatus().agents[0]?.hookTrust).toBe("disabled");
    expect(read(hooks)).toBe(original[1]);
  });

  it("flags a replaced MCP build but treats unreadable or unrelated packages as unknown", () => {
    const loaded = { location: home, version: "0.2.24" };
    expect(inspectMcpRuntime(loaded).restartRequired).toBeNull();
    write("package.json", { name: "other", version: "0.2.25" });
    expect(inspectMcpRuntime(loaded).restartRequired).toBeNull();
    write("package.json", { name: "jev-dev-harness", version: "0.2.25" });
    expect(inspectMcpRuntime(loaded)).toEqual({ loadedVersion: "0.2.24", diskVersion: "0.2.25", restartRequired: true });
    expect(inspectMcpRuntime({ ...loaded, version: "0.2.25" }).restartRequired).toBe(false);
  });

  it("registers detected clients on fresh setup, preserves other hooks and removes only Jev", () => {
    write(toml, '# unrelated\n[mcp_servers.jev_dev_other]\ncommand = "custom"\n');
    const other = { hooks: [{ type: "command", command: "other" }] };
    write(hooks, { hooks: { Stop: [other], SessionStart: [other] } });
    write(ag, { mcpServers: { existing: { command: "custom" } } });
    write(agHooks, { unrelated: { Stop: [{ command: "other" }] } });
    write(trae, {});
    const installed = configureAgents("setup", { JEV_PROVIDER: "offline" }).filter(a => a.configured);
    expect(installed.map(a => a.collection)).toEqual(["codex-stop", "antigravity-stop", "jev-only"]);
    expect(json(hooks).hooks.Stop[1].hooks[0]).toMatchObject({ type: "mcp_tool", server: "jev_dev",
      tool: "jev_capture_codex_usage", input: { turn_id: "${turn_id}" } });
    expect(json(agHooks)["jev-dev-harness-usage"].Stop[0].command).toContain("efficiency capture --platform Antigravity");
    expect(json(trae).mcpServers["jev-dev"].env.JEV_CLIENT_PLATFORM).toBe("Trae");
    expect(fs.existsSync(file(".cursor"))).toBe(false);
    const files = [toml, hooks, ag, agHooks, trae];
    const initial = files.map(read);
    configureAgents("setup", { JEV_PROVIDER: "offline" });
    configureAgents("sync");
    expect(files.map(read)).toEqual(initial);
    expect(configureAgents("inspect").filter(a => a.configured)).toEqual(installed);
    configureAgents("remove");
    expect(json(hooks).hooks).toEqual({ Stop: [other], SessionStart: [other] });
    expect(json(agHooks)).toEqual({ unrelated: { Stop: [{ command: "other" }] } });
    expect(json(ag).mcpServers).toEqual({ existing: { command: "custom" } });
    expect(parse(read(toml)).mcp_servers).toEqual({ jev_dev_other: { command: "custom" } });
    expect(read(toml)).toContain("# unrelated");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("repairs usage on update even when current, without registering new MCPs or changing pins", async () => {
    const before = codex + '[other]\nkey = 7\n';
    write(toml, before);
    write(trae, { mcpServers: { "jev-dev": registration }, keep: 1 });
    write(".cursor/mcp.json", {});
    vi.spyOn(updates, "checkForUpdates").mockResolvedValue({ ...updates.unavailableUpdate("0.2.25"),
      status: "up_to_date", latestVersion: "0.2.25", updateAvailable: false });
    await createCli().parseAsync(["node", "jev-dev", "update"]);
    expect(read(toml)).toContain('JEV_CODEX_USAGE = "1"');
    expect(read(toml)).toContain('PIN = "test-only" # keep me');
    expect(json(hooks).hooks.Stop).toHaveLength(1);
    expect(json(trae)).toEqual({ keep: 1, mcpServers: { "jev-dev": {
      ...registration, env: { ...registration.env, JEV_CLIENT_PLATFORM: "Trae" },
    } } });
    expect(json(".cursor/mcp.json")).toEqual({});
    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain("test-only");
  });

  it("does not suggest setup for a spare legacy profile when current Antigravity is configured", () => {
    const legacy = ".gemini/antigravity-ide/mcp_config.json";
    write(ag, { mcpServers: { "jev-dev": registration } });
    write(legacy, {});
    syncAgentUsage();
    const output = vi.mocked(console.log).mock.calls.flat().join("\n");
    expect(output).toContain("Optional legacy profile");
    expect(output).not.toContain("Run jev-dev setup");
    expect(json(legacy)).toEqual({});
    vi.mocked(console.log).mockClear();
    write(ag, {});
    syncAgentUsage();
    expect(vi.mocked(console.log).mock.calls.flat().join("\n")).toContain("Run jev-dev setup");
  });

  it("patches an existing inline environment without touching other tables or commands", () => {
    write(toml, '[mcp_servers.jev_dev]\ncommand = "node"\nenv = { PIN = "custom" }\n[other]\nenv = {}\n');
    write(trae, { mcpServers: { "jev-dev": registration } });
    configureAgents("setup", { TYPESAFE_API_KEY: "wizard-secret" });
    const config = parse(read(toml));
    expect(config.mcp_servers).toMatchObject({ jev_dev: { command: "node", env: { PIN: "custom", JEV_CODEX_USAGE: "1" } } });
    expect(config.other).toEqual({ env: {} });
    expect(read(trae)).not.toContain("wizard-secret");
    expect(read(toml)).not.toContain("wizard-secret");
  });

  it("respects opt-outs, malformed files, and pre-existing capture commands", () => {
    write(toml, codex);
    write(ag, { mcpServers: { "jev-dev": { ...registration, disabled: true } } });
    write(trae, "{broken");
    vi.stubEnv("JEV_AUTO_CONFIGURE_USAGE", "0");
    syncAgentUsage();
    expect(read(toml)).toBe(codex);
    vi.stubEnv("JEV_AUTO_CONFIGURE_USAGE", "");
    write(toml, codex + 'JEV_CODEX_USAGE = "0"\n');
    const results = configureAgents("sync");
    expect(results.find(a => a.platform === "Trae")?.collection).toBe("needs-review");
    expect(read(trae)).toBe("{broken");
    expect(read(toml)).toContain('JEV_CODEX_USAGE = "0"');
    expect(fs.existsSync(file(hooks))).toBe(false);
    expect(fs.existsSync(file(agHooks))).toBe(false);
    write(toml, codex);
    write(hooks, { hooks: { Stop: [{ hooks: [{ type: "command", command: "jev-dev efficiency capture" }] }] } });
    const existing = read(hooks);
    configureAgents("sync");
    expect(read(hooks)).toBe(existing);
    write(toml, "[invalid");
    configureAgents("setup", {});
    expect(read(toml)).toBe("[invalid");
  });

  it("records the Codex Stop locally, rejects mismatched sessions and skips update checks", async () => {
    write(toml, codex);
    configureAgents("sync");
    vi.stubEnv("JEV_CODEX_USAGE", "1");
    vi.stubEnv("JEV_CLIENT_PLATFORM", "Codex");
    const notify = vi.fn();
    vi.spyOn(updates, "createUpdateNotifier").mockReturnValue(notify);
    const path = write("custom codex/sessions/rollout-test.jsonl", [
      { type: "session_meta", payload: { id: "session" } },
      { type: "event_msg", timestamp: "now", payload: { type: "task_started", turn_id: "turn" } },
      { type: "turn_context", payload: { model: "gpt-6.3-astra" } },
      { type: "event_msg", payload: { type: "token_count", info: { total_token_usage: {
        input_tokens: 100, cached_input_tokens: 80, output_tokens: 20, reasoning_output_tokens: 0, total_tokens: 120,
      } } } },
    ].map(row => JSON.stringify(row)).join("\n"));
    const server = createMcpServer();
    // @ts-expect-error accessing internal request handler for testing
    const handler = server._requestHandlers.get(CallToolRequestSchema.shape.method.value);
    const stop = (session_id: string) => handler({ method: "tools/call", params: {
      name: "jev_capture_codex_usage", arguments: { session_id, turn_id: "turn", transcript_path: path } } });
    expect((await stop("wrong")).isError).toBe(true);
    expect((await stop("session")).content[0].text).toBe("{}");
    await stop("session");
    expect(getTelemetrySummary().platformUsage.rows).toMatchObject([{ platform: "Codex", tokens: 120, partialRecords: 1,
      records: 1, inputTokens: 100, cachedInputTokens: 80, outputTokens: 20, standardCredits: 0.0248, credits: null }]);
    expect(efficiencyStatus().agents[0]).toMatchObject({ lastStopAt: expect.any(String), lastCollectedAt: expect.any(String),
      lastMcp: { restartRequired: false }, lastSample: { complete: false, source: "codex", standardCredits: 0.0248, credits: null } });
    expect(notify).not.toHaveBeenCalled();
  });

  it("captures only the last Antigravity turn, deduplicates steps and keeps absent counters unknown", () => {
    const id = "12345678-1234-1234-1234-123456789abc";
    const transcript = ".gemini/antigravity/brain/" + id + "/.system_generated/logs/transcript.jsonl";
    const user = { type: "USER_INPUT", source: "USER_EXPLICIT", step_index: 0 };
    const response = { type: "PLANNER_RESPONSE", source: "MODEL", status: "DONE", step_index: 1,
      input_tokens: 20, cache_read_tokens: 100, output_tokens: 5, thinking: "PRIVATE" };
    const current = { ...response, step_index: 3 };
    const capture = (steps: object[]) => parseAgentCapture({ hookEventName: "Stop", conversationId: id,
      transcriptPath: write(transcript, steps.map(row => JSON.stringify(row)).join("\n")),
      fullyIdle: true, terminationReason: "NO_TOOL_CALL" }, "Antigravity").sample;
    const sample = capture([user, response, { ...user, step_index: 2 }, current, current]);
    expect(sample).toMatchObject({ complete: true, credits: null, usage: {
      totalTokens: 125, inputTokens: 120, cachedInputTokens: 100, outputTokens: 5 } });
    expect(JSON.stringify(sample)).not.toContain("PRIVATE");
    expect(capture([user, { ...response, input_tokens: null }])).toMatchObject({
      complete: false, usage: { totalTokens: null } });
    expect(() => parseAgentCapture({ hookEventName: "Stop", conversationId: id,
      transcriptPath: write("other.jsonl", "{}") }, "Antigravity")).toThrow();
  });
});
