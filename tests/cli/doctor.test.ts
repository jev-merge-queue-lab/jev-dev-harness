import { afterEach, describe, it, expect, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import { SafeJevClient } from "../../src/shared/typesafe-client.js";
import { runDoctorCommand, getAgentRuleContent } from "../../src/cli/doctor.js";

describe("Doctor CLI Command", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
  it("generates agent rule content with required directives", () => {
    const content = getAgentRuleContent();
    expect(content).toContain("Jev Developer Harness");
    expect(content).toContain("Tool Call Guard");
    expect(content).toContain("Context Ranker");
    expect(content).toContain("Patch Reviewer");
    expect(content).toContain("### ⚡ Eficiência Jev");
  });

  it("executes runDoctorCommand in JSON mode and returns valid report", async () => {
    const home = path.dirname(process.env.JEV_TELEMETRY_FILE!);
    vi.spyOn(os, "homedir").mockReturnValue(home);
    vi.stubEnv("CODEX_HOME", path.join(home, ".codex"));
    vi.stubEnv("APPDATA", path.join(home, "app"));
    vi.spyOn(SafeJevClient.prototype, "systemOne").mockRejectedValue(new Error("Offline test"));
    vi.spyOn(console, "log").mockImplementation(() => {});
    const report = await runDoctorCommand({ json: true });

    expect(report).toBeDefined();
    expect(report.environment).toBeDefined();
    expect(report.environment.nodeVersion).toBe(process.version);
    expect(report.mcpAgents.length).toBeGreaterThan(0);
    expect(report.telemetry.filePath).toBe(process.env.JEV_TELEMETRY_FILE);
    expect(report.usageDiagnostics).toEqual([]);
    expect(report.connection.ok).toBe(false);
    expect(report.telemetry.pingEmitted).toBe(true);
    expect(report.rules).toBeDefined();
    expect(typeof report.rules.hasCodexMd).toBe("boolean");
    expect(typeof report.rules.hasClineRules).toBe("boolean");
    expect(typeof report.rules.hasWindsurfRules).toBe("boolean");
    expect(typeof report.rules.hasCopilotRules).toBe("boolean");
    expect(typeof report.rules.hasJevCacheIgnored).toBe("boolean");
    expect(report.rules.hasJevCacheIgnored).toBe(true);
    expect(typeof report.rules.hasJevCacheTracked).toBe("boolean");
    expect(report.rules.hasJevCacheTracked).toBe(false);
  });
});
