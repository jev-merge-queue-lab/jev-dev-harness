import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import * as updates from "../../src/shared/update-checker.js";
import * as contextRanker from "../../src/context-ranker/index.js";
import * as version from "../../src/shared/version.js";
import { TelemetryCollector } from "../../src/shared/telemetry.js";
import { createMcpServer, TOOLS } from "../../src/mcp/server.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

describe("MCP Server", () => {
  beforeEach(() => { vi.spyOn(updates, "createUpdateNotifier").mockReturnValue(async () => null); });
  afterEach(() => { vi.restoreAllMocks(); });
  it("reports an in-place package replacement on a running server while preserving the tool result", async () => {
    const server = createMcpServer();
    const runtime = { loadedVersion: "0.2.25", diskVersion: "0.2.26", restartRequired: true };
    vi.spyOn(version, "inspectMcpRuntime").mockReturnValue(runtime);
    vi.spyOn(contextRanker, "rankContext").mockResolvedValue({
      task: "test", repoPath: "/repo", selected: [], metrics: new TelemetryCollector().getMetrics(),
      fallbackUsed: false, timestamp: new Date().toISOString(),
    });
    // @ts-expect-error accessing internal request handler for testing
    const handler = server._requestHandlers.get(CallToolRequestSchema.shape.method.value);
    const response = await handler({ method: "tools/call", params: { name: "jev_rank_context", arguments: { task: "test" } } });
    expect(JSON.parse(response.content[0].text).efficiencyReport.mcpRuntime).toEqual(runtime);
    expect(JSON.parse(response.content[1].text).instructionForAgent).toContain("restart");
  });
  it("appends a single shared notice without altering tool errors or logging to stdout", async () => {
    const notice = { ...updates.unavailableUpdate("0.2.12"), notice: "Shared update notice" };
    const next = vi.fn().mockResolvedValueOnce(notice).mockResolvedValue(null);
    vi.mocked(updates.createUpdateNotifier).mockReturnValue(next);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const server = createMcpServer();
    // @ts-expect-error accessing internal request handler for testing
    const handler = server._requestHandlers.get(CallToolRequestSchema.shape.method.value);
    const request = { method: "tools/call", params: { name: "unknown", arguments: {} } };
    const first = await handler(request), second = await handler(request);
    expect(first.isError).toBe(true);
    expect(first.content[0]).toEqual(second.content[0]);
    expect(JSON.parse(first.content[1].text).updateNotice.notice).toBe("Shared update notice");
    expect(second.content).toHaveLength(1);
    expect(log).not.toHaveBeenCalled();
  });
  it("rejects a missing comparison manifest without inventing savings", async () => {
    const server = createMcpServer();
    // @ts-expect-error accessing internal request handler for testing
    const handler = server._requestHandlers.get(CallToolRequestSchema.shape.method.value);
    const result = await handler({ method: "tools/call", params: {
      name: "jev_compare_usage", arguments: { manifestPath: "missing-comparison-test-file.json" } } });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error executing jev_compare_usage");
    expect(result.content[0].text).not.toContain("economizados");
  });
  it("does not claim command/diff audits or savings for an isolated ranking", async () => {
    const metrics = new TelemetryCollector().getMetrics();
    const rank = vi.spyOn(contextRanker, "rankContext").mockResolvedValue({
      task: "test", repoPath: "/repo", selected: [], metrics,
      fallbackUsed: false, timestamp: new Date().toISOString(),
    });
    try {
      const server = createMcpServer();
      // @ts-expect-error accessing internal request handler for testing
      const handler = server._requestHandlers.get(CallToolRequestSchema.shape.method.value);
      const response = await handler({ method: "tools/call", params: { name: "jev_rank_context", arguments: { task: "test" } } });
      const report = JSON.parse(response.content[0].text).efficiencyReport;
      expect(report).toMatchObject({ entriesFound: 0, newModelCalls: 0,
        reportedCostUsd: null, tokenSavings: null, moneySavings: null,
        commandAudit: "not_executed", diffAudit: "not_executed" });
      expect(report).not.toHaveProperty("estimatedTokensSaved");
      expect(report.instructionForAgent).not.toContain("Comandos e diffs auditados");
    } finally { rank.mockRestore(); }
  });
  it("passes the scan budget and exposes partial scan coverage", async () => {
    const collector = new TelemetryCollector();
    Object.assign(collector, { scanPartial: true, scanBudgetMs: 25, scanElapsedMs: 26 });
    const rank = vi.spyOn(contextRanker, "rankContext").mockResolvedValue({
      task: "test", repoPath: "/repo", selected: [], metrics: collector.getMetrics(),
      fallbackUsed: false, timestamp: new Date().toISOString(),
    });
    const server = createMcpServer();
    // @ts-expect-error accessing internal request handler for testing
    const handler = server._requestHandlers.get(CallToolRequestSchema.shape.method.value);
    const response = await handler({ method: "tools/call", params: { name: "jev_rank_context", arguments: { task: "test", scanBudgetMs: 25 } } });
    expect(rank).toHaveBeenCalledWith(expect.objectContaining({ scanBudgetMs: 25 }));
    const result = JSON.parse(response.content[0].text);
    expect(result.metrics.scanPartial).toBe(true);
    expect(result.efficiencyReport.summaryMessage).toContain("arquivos relevantes podem não ter sido visitados");
  });
  it("exposes ranking, checks and measured usage comparison in TOOLS list", () => {
    const toolNames = TOOLS.map((t) => t.name);
    expect(toolNames).toContain("jev_rank_context");
    expect(toolNames).toContain("jev_rank_tools");
    expect(toolNames).toContain("jev_guard_check");
    expect(toolNames).toContain("jev_review_patch");
    expect(toolNames).toContain("jev_lint_semantic");
    expect(toolNames).toContain("jev_compare_usage");
  });

  it("handles ListTools request correctly", async () => {
    const server = createMcpServer();
    // @ts-expect-error accessing internal request handler for testing
    const handler = server._requestHandlers.get(ListToolsRequestSchema.shape.method.value);
    expect(handler).toBeDefined();

    const result = await handler({ method: "tools/list", params: {} });
    expect(result.tools.length).toBe(8);
  });

  it("handles CallTool request for jev_guard_check", async () => {
    const server = createMcpServer();
    // @ts-expect-error accessing internal request handler for testing
    const handler = server._requestHandlers.get(CallToolRequestSchema.shape.method.value);
    expect(handler).toBeDefined();

    const responseSafe = await handler({
      method: "tools/call",
      params: {
        name: "jev_guard_check",
        arguments: { command: "git status" },
      },
    });

    expect(responseSafe.content).toBeDefined();
    expect(responseSafe.content[0].type).toBe("text");
    const parsedSafe = JSON.parse(responseSafe.content[0].text);
    expect(parsedSafe.allowed).toBe(true);
    expect(parsedSafe.category).toBe("read-only");
    expect(parsedSafe.efficiencyReport).toMatchObject({ newModelCalls: 0, validatedResponses: 0,
      newTokens: { input: 0, output: 0 }, reportedCostUsd: null, priceEstimate: null });

    const responseDestructive = await handler({
      method: "tools/call",
      params: {
        name: "jev_guard_check",
        arguments: { command: "rm -rf /" },
      },
    });

    const parsedDestructive = JSON.parse(responseDestructive.content[0].text);
    expect(parsedDestructive.allowed).toBe(false);
    expect(parsedDestructive.requiresConfirmation).toBe(true);
  });

  it("handles CallTool request for jev_rank_tools", async () => {
    const server = createMcpServer();
    // @ts-expect-error accessing internal request handler for testing
    const handler = server._requestHandlers.get(CallToolRequestSchema.shape.method.value);
    expect(handler).toBeDefined();

    const response = await handler({
      method: "tools/call",
      params: {
        name: "jev_rank_tools",
        arguments: {
          task: "Search for files in repository",
          tools: [
            { name: "find_files", description: "Search for files by path pattern" },
            { name: "send_payment", description: "Process a stripe payment charge" },
            { name: "create_database", description: "Provision a new Postgres database" },
          ],
          top: 1,
        },
      },
    });

    expect(response.content).toBeDefined();
    expect(response.content[0].type).toBe("text");
    const parsed = JSON.parse(response.content[0].text);
    expect(parsed.selected.length).toBe(1);
    expect(parsed.selected[0].name).toBe("find_files");
    expect(parsed.pruned).toContain("send_payment");
  });
});
