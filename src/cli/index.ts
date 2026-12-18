import { Command } from "commander";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { rankContext } from "../context-ranker/index.js";
import { installGitHook, uninstallGitHook } from "../hooks/index.js";
import { reviewPatchPipeline } from "../patch-reviewer/index.js";
import { lintSemantic } from "../semantic-linter/index.js";
import { guardCheck } from "../tool-guard/index.js";
import { rankTools } from "../tool-ranker/index.js";
import { startProxyServer } from "../proxy/index.js";
import { startMcpServer } from "../mcp/index.js";
import { printTerminalComparison } from "./compare.js";
import { runDelegateReview } from "./delegate.js";
import { runSetupWizard } from "./setup.js";
import { syncAgentUsage } from "./agents.js";
import { runProviderCommand } from "./provider.js";
import { startDashboardServer } from "./dashboard.js";
import { runDoctorCommand } from "./doctor.js";
import { runUninstallCommand } from "./uninstall.js";
import { runVersionCommand } from "./version.js";
import { runCreateJevPullRequest } from "./pr.js";
import { checkForUpdates, printUpdateNotification, clearUpdateCache } from "../shared/update-checker.js";
import { detectPlatform, recordTelemetryEvent, TelemetryCollector } from "../shared/telemetry.js";
import { activeCodexUsage } from "../shared/agent-collection.js";
import { getHarnessVersion } from "../shared/version.js";
import { beginMeasurement, finishMeasurement, withMeasurementRun } from "../shared/measurement-ledger.js";
import { captureAgentUsage } from "./capture.js";
import { printEfficiencyStatus } from "./usage-status.js";
import { compareUsageRuns, importCodexUsage, listCodexUsage } from "../shared/usage-comparison.js";
import { buildContextEfficiencyReport } from "../shared/efficiency.js";
import { importAgentUsage, exportAgentUsage } from "../shared/agent-usage.js";

export function createCli(): Command {
  const program = new Command();
  const currentVersion = getHarnessVersion();

  program
    .name("jev-dev")
    .description("Developer Harness with TypeSafe AI / Jev for AI Coding Agents")
    .version(currentVersion);

  program.command("pr").description("Maintainer-only pull requests for the JEV repository")
    .command("create")
    .description("Open a new JEV PR to main and request its protected merge queue")
    .requiredOption("--head <branch>", "Topic branch already published to the JEV repository")
    .requiredOption("--title <title>", "Pull request title")
    .option("--body <text>", "Pull request description")
    .option("--draft", "Create a draft without requesting the merge queue")
    .action(runCreateJevPullRequest);

  // Explicit delegation bridge: JSON-only, offline-only, no execution or update lookup.
  program.command("delegate").description("Explicit advisory handoff for delegated coding tasks")
    .command("review")
    .description("Review a bounded command envelope offline; never executes or authorizes its content")
    .option("--input <path>", "Explicit JSON file or - for stdin", "-")
    .option("--json", "JSON receipts are always emitted", true)
    .action(runDelegateReview);

  // ==========================================
  // COMMAND: context rank (Phase 2)
  // ==========================================
  const contextCommand = program
    .command("context")
    .description("Context management and intelligent selection");

  const efficiencyCommand = program.command("efficiency")
    .description("Import and compare reported usage across agent harnesses; no synthetic savings");
  efficiencyCommand.command("status")
    .description("Inspect registration, observed agent counters and the last comparison offline")
    .option("--json", "Return diagnostics without configuration paths or prompts")
    .action(printEfficiencyStatus);
  efficiencyCommand.command("capture")
    .description("Capture one Codex or Antigravity Stop hook or provider usage event from stdin, without inference")
    .option("--platform <name>", "Host agent for SDK events (e.g. Antigravity, Trae, Cursor)")
    .action(captureAgentUsage);
  efficiencyCommand.command("import")
    .requiredOption("--input <path>", "Agent usage export or Codex rollout")
    .option("--format <format>", "agent_usage_v1 or codex_rollout_jsonl", "agent_usage_v1")
    .option("--turn-id <id>", "Codex interval to import")
    .option("--output <path>", "Write sanitized agent export without overwriting; agent_usage_v1 only")
    .action(options => {
      try {
        if (!["agent_usage_v1", "codex_rollout_jsonl"].includes(options.format)) throw new Error("Unsupported agent import format");
        const result = options.format === "codex_rollout_jsonl"
          ? importCodexUsage(path.resolve(options.input), options.turnId) : importAgentUsage(path.resolve(options.input));
        if (options.output) {
          if (options.format !== "agent_usage_v1") throw new Error("Codex imports retain their original source format");
          exportAgentUsage(path.resolve(options.output), result);
        }
        console.log(JSON.stringify(result, null, 2));
      } catch (err) { console.error("Usage import error:", (err as Error).message); process.exitCode = 1; }
    });
  efficiencyCommand.command("list")
    .option("--sessions-path <path>", "Codex rollout directory", path.join(os.homedir(), ".codex", "sessions"))
    .option("--repo <path>", "Filter by the repository recorded in Codex metadata", ".")
    .option("--limit <number>", "Maximum completed intervals", value => Number(value), 20)
    .option("--include-internal", "Include internal Codex reviewer intervals", false)
    .option("--json", "Output paths, counters and provenance without chat content", false)
    .action((options) => {
      try {
        const result = listCodexUsage(path.resolve(options.sessionsPath), path.resolve(options.repo), options.limit, options.includeInternal);
        if (options.json) console.log(JSON.stringify(result, null, 2));
        else {
          console.table(result.intervals.map(run => ({ session: run.sessionId, turn: run.turnId,
            startedAt: run.startedAt, model: run.model, revision: run.initialRevision,
            tokens: run.usage.totalTokens, cachedInput: run.usage.cachedInputTokens })));
          console.log(`Scanned ${result.filesScanned} files; ${result.unavailableIntervals} unavailable intervals. Baseline equivalence is not inferred.`);
        }
      } catch (err) {
        console.error("Usage discovery error:", (err as Error).message);
        process.exitCode = 1;
      }
    });
  for (const operation of ["begin", "finish"] as const) {
    efficiencyCommand.command(operation).requiredOption("--run-id <id>", "Unique measurement run ID")
      .action((options) => {
        try {
          console.log(operation === "begin" ? beginMeasurement(options.runId) : finishMeasurement(options.runId));
        } catch (err) {
          console.error("Measurement error:", (err as Error).message);
          process.exitCode = 1;
        }
      });
  }
  efficiencyCommand.command("compare")
    .requiredOption("--manifest <path>", "Manifest with rollout intervals and validation receipts")
    .option("--json", "Return observed usage and provenance as JSON", false)
    .option("--no-record", "Do not record the comparison in local telemetry")
    .action((options) => {
      try {
        const result = compareUsageRuns(path.resolve(options.manifest));
        if (options.record !== false) recordTelemetryEvent({ type: "usage_comparison", comparison: result,
          latencyMs: result.latencyMs, provider: "offline", platform: "Terminal CLI" });
        console.log(options.json ? JSON.stringify(result, null, 2) : result.summaryMessage);
      } catch (err) {
        console.error("Usage comparison error:", (err as Error).message);
        process.exitCode = 1;
      }
    });

  contextCommand
    .command("rank")
    .description("Rank candidate files and snippets for a given coding task")
    .requiredOption("-t, --task <task>", "Task description or objective")
    .option("-p, --path <path>", "Repository path", ".")
    .option("--top <number>", "Maximum number of files to select", (val) => parseInt(val, 10), 10)
    .option("--threshold <number>", "Minimum score threshold", (val) => parseFloat(val), 0.15)
    .option("--scan-budget-ms <number>", "Cooperative scan budget in milliseconds (default: 3000)", Number)
    .option("--json", "Output machine-readable stable JSON format", false)
    .option("--no-cache", "Disable caching")
    .option("--no-jev", "Disable Jev semantic evaluation (force deterministic fallback)")
    .option("--platform <platform>", "Originating agent platform (e.g. Codex, Claude, Trae, Antigravity)")
    .action(async (options) => {
      try {
        const repoPath = path.resolve(options.path);

        const result = await rankContext({
          task: options.task,
          repoPath,
          top: options.top,
          threshold: options.threshold,
          scanBudgetMs: options.scanBudgetMs,
          useCache: options.cache !== false,
          useJev: options.jev !== false,
        });

        const platform = options.platform || detectPlatform();
        const agentUsage = activeCodexUsage(platform);
        recordTelemetryEvent({
          type: "context_rank",
          agentUsage,
          provider: result.metrics.provider,
          decisionMetrics: result.metrics,
          task: result.task,
          initialCandidates: result.metrics.initialCandidates,
          selectedFiles: result.selected.length,
          reductionPct:
            result.metrics.initialCandidates > 0
              ? Math.round(
                  ((result.metrics.initialCandidates - result.selected.length) /
                    result.metrics.initialCandidates) *
                    100
                )
              : 0,
          latencyMs: result.metrics.latencyMs,
          platform,
        });

        if (options.json) {
          console.log(JSON.stringify({ ...result, efficiencyReport: buildContextEfficiencyReport(result.metrics, agentUsage) }, null, 2));
          return;
        }

        console.log("\n=======================================================");
        console.log("             JEV CONTEXT RANKER (PHASE 2)             ");
        console.log("=======================================================\n");
        console.log(`Task:        ${result.task}`);
        console.log(`Repository:  ${result.repoPath}`);
        console.log(
          `Mode:        ${
            result.fallbackUsed
              ? `[FALLBACK/PARTIAL] ${result.metrics.fallbackReason || "Active"}`
              : `[ACTIVE] ${result.metrics.provider}: ${result.metrics.decisionModels?.join(", ") || "no remote decisions"}`
          }`
        );
        console.log(`Selected:    ${result.selected.length} file(s)\n`);
        if (result.metrics.scanPartial) {
          console.log(`WARNING: Partial scan (budget ${result.metrics.scanBudgetMs}ms, elapsed ${result.metrics.scanElapsedMs}ms); relevant files may be missing.\n`);
        }

        if (result.selected.length === 0) {
          console.log(result.metrics.scanPartial
            ? "  No matching files found in the partial scan.\n"
            : "  No matching files exceeded the relevance threshold.\n");
        } else {
          console.log("--- RANKED CONTEXT FILES ---");
          result.selected.forEach((item, index) => {
            const pctScore = (item.score * 100).toFixed(1);
            const pctConf = (item.confidence * 100).toFixed(0);
            console.log(
              `#${index + 1} [${pctScore}% | conf: ${pctConf}% | ${item.role}] ${item.path}`
            );
            console.log(`    Reason: ${item.reason}`);
          });
          console.log("");
        }

        console.log("--- METRICS & TELEMETRY ---");
        console.log(`  Entries visited:   ${result.metrics.initialCandidates} (excluding contents of ignored directories)`);
        console.log(`  Filtered files:    ${result.metrics.filteredCandidates}`);
        console.log(`  Candidates evaluated: ${result.metrics.evaluatedCandidates}`);
        console.log(`  Jev decisions (incl. cache): ${result.metrics.evaluatedByJev}`);
        console.log(`  New logical model calls: ${result.metrics.newModelCalls === 0 ? "none" : result.metrics.newModelCalls}`);
        console.log(`  LLM emulation:     ${result.metrics.evaluatedByLlm ?? 0}`);
        console.log(`  Reported cost USD: ${result.metrics.reportedCostUsd ?? "unavailable"} (${result.metrics.costedRequests ?? 0} priced responses)`);
        if (result.metrics.estimatedRequests) {
          console.log(`  Estimated list price USD: ${result.metrics.estimatedCostUsd} (${result.metrics.estimatedRequests} responses without a reported cost, estimated discount USD ${result.metrics.estimatedDiscountUsd} vs standard rate)`);
        }
        if (result.metrics.cachedInputRequests) {
          console.log(`  Original input tokens reused: ${result.metrics.cachedInputTokens} (${result.metrics.cachedInputRequests}/${result.metrics.cacheHits} hits with usage)`);
        }
        console.log(`  Tokens (in/out):   ${result.metrics.tokensSent ?? "not informed"} / ${result.metrics.tokensReceived ?? "not informed"}`);
        console.log(`  Cache hits/misses: ${result.metrics.cacheHits} / ${result.metrics.cacheMisses}`);
        const estimate = result.metrics.contextEstimate;
        if (estimate) console.log(`  Omitted snippets: ${estimate.omittedSnippets}/${estimate.candidateSnippets} (~${estimate.potentialTokens} potential tokens if all were read, not measured savings)`);
        if (agentUsage) {
          const { usage, credits, standardCredits } = agentUsage;
          console.log(`  Agent (${agentUsage.complete ? "complete" : "partial"}): ${usage.totalTokens ?? "?"} tokens (input ${usage.inputTokens ?? "?"}, cached ${usage.cachedInputTokens ?? "?"}, output ${usage.outputTokens ?? "?"})`);
          console.log(`  Reported credits: ${credits ? credits.amount + " " + credits.unit : "unknown"}. Standard estimate: ${standardCredits ?? "unavailable"}`);
        }
        console.log(`  Total latency:     ${result.metrics.latencyMs}ms`);
        console.log("=======================================================\n");
      } catch (err) {
        console.error("Error executing context ranker:", (err as Error).message);
        process.exit(1);
      }
    });

  // ==========================================
  // COMMAND: patch review (Phase 3)
  // ==========================================
  const patchCommand = program
    .command("patch")
    .description("Patch and diff audit before commits or pull requests");

  patchCommand
    .command("review")
    .description("Audit a git diff against a task description for scope, regression risk, and secrets")
    .requiredOption("-t, --task <task>", "Task description or objective")
    .option("-p, --path <path>", "Repository path", ".")
    .option("--diff <string>", "Raw unified diff string")
    .option("--diff-file <path>", "Path to diff file")
    .option("--staged", "Audit staged changes (git diff --staged)", false)
    .option("--commit-range <range>", "Git commit range (e.g. HEAD~1)")
    .option("--json", "Output machine-readable stable JSON format", false)
    .option("--no-jev", "Disable Jev semantic evaluation (force deterministic fallback)")
    .option("--platform <platform>", "Originating agent platform (e.g. Codex, Claude, Trae, Antigravity)")
    .action(async (options) => {
      try {
        const repoPath = path.resolve(options.path);

        const usage = new TelemetryCollector();
        const result = await withMeasurementRun(undefined, () => reviewPatchPipeline({
          task: options.task,
          repoPath,
          diff: options.diff,
          diffPath: options.diffFile,
          staged: options.staged,
          commitRange: options.commitRange,
          useJev: options.jev !== false,
        }), usage);

        recordTelemetryEvent({
          type: "patch_review",
          decisionMetrics: usage.getMetrics(),
          task: result.task,
          status: result.status,
          riskScore: result.riskScore,
          filesCount: result.filesChanged.length,
          additions: result.additions,
          deletions: result.deletions,
          latencyMs: result.latencyMs,
          platform: options.platform,
        });

        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
          if (result.status === "BLOCK_HUMAN_REQUIRED") process.exitCode = 2;
          return;
        }

        console.log("\n=======================================================");
        console.log("             JEV PATCH REVIEWER (PHASE 3)             ");
        console.log("=======================================================\n");
        console.log(`Task:        ${result.task}`);
        console.log(`Status:      [${result.status}] (Risk Score: ${result.riskScore.toFixed(1)}/100)`);
        console.log(
          `Mode:        ${
            result.fallbackUsed
              ? `[FALLBACK] Deterministic (${result.fallbackReason || "Offline"})`
              : `[ACTIVE] ${result.provider === "openrouter" ? "OpenRouter" : "TypeSafe Jev System One"}`
          }`
        );
        console.log(
          `Diff Stats:  ${result.filesChanged.length} file(s), +${result.additions} / -${result.deletions} lines\n`
        );

        console.log("--- JUDGMENTS BREAKDOWN ---");
        const j = result.judgments;
        console.log(`  Regression Risk:   ${j.regressionRisk.toFixed(1)} / 4.0`);
        console.log(`  Out Of Scope:      ${(j.isOutOfScope * 100).toFixed(0)}%`);
        console.log(`  Modifies Auth:     ${(j.modifiesAuth * 100).toFixed(0)}%`);
        console.log(`  Modifies Database: ${(j.modifiesDatabase * 100).toFixed(0)}%`);
        console.log(`  Missing Tests:     ${(j.missingTests * 100).toFixed(0)}%`);
        console.log(`  Exposes Secrets:   ${(j.exposesSecrets * 100).toFixed(0)}%`);
        console.log(`  Confidence:        ${(j.confidence * 100).toFixed(0)}%\n`);

        if (result.warnings.length > 0) {
          console.log("--- WARNINGS & ADVISORIES ---");
          for (const w of result.warnings) {
            console.log(`  [!] ${w}`);
          }
          console.log("");
        }

        if (result.filesChanged.length > 0) {
          console.log("--- FILES EVALUATED ---");
          for (const f of result.filesChanged) {
            console.log(`  * ${f}`);
          }
          console.log("");
        }

        console.log(`Total Latency: ${result.latencyMs}ms`);
        console.log("=======================================================\n");

        if (result.status === "BLOCK_HUMAN_REQUIRED") {
          process.exit(2);
        }
      } catch (err) {
        console.error("Error executing patch reviewer:", (err as Error).message);
        process.exit(1);
      }
    });

  // ==========================================
  // COMMAND: guard check (Phase 3)
  // ==========================================
  const guardCommand = program
    .command("guard")
    .description("Tool call and command security interceptor");

  guardCommand
    .command("check")
    .description("Verify safety of a shell command before executing")
    .requiredOption("-c, --command <command>", "The command string to evaluate")
    .option("-t, --task <task>", "Task context")
    .option("--allow-network", "Authorize network commands", false)
    .option("--allow-production", "Authorize production/cloud commands", false)
    .option("--json", "Output machine-readable stable JSON format", false)
    .option("--no-jev", "Disable Jev semantic evaluation (force deterministic fallback)")
    .option("--platform <platform>", "Originating agent platform (e.g. Codex, Claude, Trae, Antigravity)")
    .action(async (options) => {
      try {
        const usage = new TelemetryCollector();
        const result = await withMeasurementRun(undefined, () => guardCheck({
          command: options.command,
          task: options.task,
          allowNetwork: options.allowNetwork,
          allowProduction: options.allowProduction,
          useJev: options.jev !== false,
        }), usage);

        recordTelemetryEvent({
          type: "guard_check",
          decisionMetrics: usage.getMetrics(),
          command: result.command,
          category: result.category,
          allowed: result.allowed,
          riskLevel: result.riskLevel,
          reason: result.reason,
          latencyMs: result.latencyMs,
          platform: options.platform,
        });

        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
          if (!result.allowed && result.requiresConfirmation) process.exitCode = 1;
          return;
        }

        console.log("\n=======================================================");
        console.log("             JEV TOOL CALL GUARD (PHASE 3)            ");
        console.log("=======================================================\n");
        console.log(`Command:     ${result.command}`);
        console.log(
          `Decision:    ${result.allowed ? "[ALLOWED]" : "[BLOCKED / CONFIRMATION REQUIRED]"}`
        );
        console.log(`Category:    ${result.category}`);
        console.log(`Risk Level:  ${result.riskLevel.toUpperCase()}`);
        console.log(`Requires Confirmation: ${result.requiresConfirmation ? "YES" : "NO"}`);
        console.log(`Reason:      ${result.reason}`);
        if (result.matchedRule) {
          console.log(`Rule:        ${result.matchedRule}`);
        }
        console.log(
          `Mode:        ${
            result.fallbackUsed
              ? `[FALLBACK] (${result.fallbackReason || "Offline"})`
              : result.provider
              ? `[ACTIVE] ${result.provider}`
              : "[DETERMINISTIC RULE]"
          }`
        );
        console.log(`Latency:     ${result.latencyMs}ms`);
        console.log("=======================================================\n");

        if (!result.allowed && result.requiresConfirmation) {
          process.exit(1);
        }
      } catch (err) {
        console.error("Error executing tool guard:", (err as Error).message);
        process.exit(1);
      }
    });

  // ==========================================
  // COMMAND: lint semantic (Phase 8)
  // ==========================================
  const lintCommand = program
    .command("lint")
    .description("Semantic linting against architectural and security drift (Phase 8)");

  lintCommand
    .command("semantic")
    .description("Run semantic checks over git diff or commit range")
    .option("-p, --path <path>", "Repository path", ".")
    .option("--diff <string>", "Raw unified diff string")
    .option("--diff-file <path>", "Path to diff file")
    .option("--staged", "Lint staged changes (git diff --staged)", false)
    .option("--commit-range <range>", "Git commit range (e.g. HEAD~1)")
    .option("--advisory", "Advisory mode (does not fail CI process exit code)", false)
    .option("--json", "Output machine-readable stable JSON format", false)
    .option("--no-jev", "Disable Jev semantic evaluation (force deterministic fallback)")
    .option("--platform <platform>", "Originating agent platform (e.g. Codex, Claude, Trae, Antigravity)")
    .action(async (options) => {
      try {
        const repoPath = path.resolve(options.path);

        const usage = new TelemetryCollector();
        const result = await withMeasurementRun(undefined, () => lintSemantic({
          repoPath,
          diff: options.diff,
          diffPath: options.diffFile,
          staged: options.staged,
          commitRange: options.commitRange,
          advisoryOnly: options.advisory,
          useJev: options.jev !== false,
        }), usage);

        recordTelemetryEvent({
          type: "lint_semantic",
          decisionMetrics: usage.getMetrics(),
          status: result.passed ? "PASSED" : "FAILED",
          passed: result.passed,
          violationsCount: result.failedRules,
          latencyMs: result.latencyMs,
          platform: options.platform,
        });

        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
          if (!result.passed && !options.advisory) process.exitCode = 1;
          return;
        }

        console.log("\n=======================================================");
        console.log("             JEV SEMANTIC LINTER (PHASE 8)            ");
        console.log("=======================================================\n");
        console.log(`Status:      ${result.passed ? "[PASSED]" : "[FAILED]"}`);
        console.log(`Summary:     ${result.passedRules}/${result.totalRules} passed (${result.failedRules} violations, ${result.advisoriesCount} advisories)`);
        console.log(`Evaluated:   ${result.filesEvaluated.length} file(s)`);
        console.log(
          `Mode:        ${
            result.fallbackUsed
              ? "[FALLBACK] Deterministic"
              : `[ACTIVE] ${result.provider || "TypeSafe Jev"}`
          }`
        );
        console.log(`Latency:     ${result.latencyMs}ms\n`);

        console.log("--- EVALUATED SEMANTIC RULES ---");
        for (const ev of result.evaluations) {
          const icon = ev.passed ? "✓ PASS" : `✗ ${ev.severity.toUpperCase()}`;
          console.log(`  [${icon}] ${ev.ruleName}`);
          console.log(`      ${ev.message}`);
        }
        console.log("\n=======================================================\n");

        if (!result.passed && !options.advisory) {
          process.exit(1);
        }
      } catch (err) {
        console.error("Error executing semantic linter:", (err as Error).message);
        process.exit(1);
      }
    });

  // ==========================================
  // COMMAND: hooks (Automation)
  // ==========================================
  const hooksCommand = program
    .command("hooks")
    .description("Manage git hooks automation");

  hooksCommand
    .command("install")
    .description("Install pre-commit safety hook in target repository")
    .option("-p, --path <path>", "Repository path", ".")
    .option("--policy <policy>", "Failure policy when CLI fails: 'fail-open' (default) or 'fail-closed'", "fail-open")
    .option("-f, --force", "Overwrite existing hook if present", false)
    .action((options) => {
      try {
        const policy = options.policy === "fail-closed" ? "fail-closed" : "fail-open";
        const res = installGitHook(options.path, { policy, force: options.force });
        console.log(`[Jev Hook] ${res.message}`);
      } catch (err) {
        console.error("[Jev Hook Error]:", (err as Error).message);
        process.exit(1);
      }
    });

  hooksCommand
    .command("uninstall")
    .description("Remove pre-commit safety hook from target repository")
    .option("-p, --path <path>", "Repository path", ".")
    .option("-f, --force", "Force removal even if not installed by Jev", false)
    .action((options) => {
      try {
        const res = uninstallGitHook(options.path, { force: options.force });
        console.log(`[Jev Hook] ${res.message}`);
      } catch (err) {
        console.error("[Jev Hook Error]:", (err as Error).message);
        process.exit(1);
      }
    });

  // ==========================================
  // COMMAND: mcp (Model Context Protocol Server)
  // ==========================================
  program
    .command("mcp")
    .description("Start the Model Context Protocol (MCP) server over stdio")
    .action(async () => {
      try {
        await startMcpServer();
      } catch (err) {
        console.error("Failed to start MCP server:", (err as Error).message);
        process.exit(1);
      }
    });

  // ==========================================
  // COMMAND: compare (Benchmark & ROI Showcase)
  // ==========================================
  program
    .command("compare")
    .description("Showcase benchmark and cost/token comparison with vs without Jev")
    .option("--json", "Output machine-readable stable JSON format", false)
    .action((options) => {
      printTerminalComparison(options.json);
    });

  // ==========================================
  // COMMAND: setup / init (Interactive Wizard)
  // ==========================================
  program
    .command("setup")
    .alias("init")
    .description("Configure your global provider and agent integrations")
    .option("--local", "Configure only this project's .env and agent rules", false)
    .option("--provider <provider>", "Preset provider (typesafe, vercel, openrouter, offline)")
    .option("--key <key>", "Preset API key")
    .option("--model <model>", "Preset model")
    .option("-y, --yes", "Run in non-interactive mode", false)
    .action(async (options) => {
      await runSetupWizard({
        local: options.local,
        provider: options.provider,
        key: options.key,
        model: options.model,
        nonInteractive: options.yes,
      });
    });

  // ==========================================
  // COMMAND: provider (Inspect or Switch Active AI Provider)
  // ==========================================
  program
    .command("provider [target]")
    .description("Inspect or switch active AI provider (typesafe, vercel, openrouter, offline)")
    .action(async (target) => {
      await runProviderCommand(target);
    });

  // ==========================================
  // COMMAND: dashboard (Live Telemetry Monitor)
  // ==========================================
  program
    .command("dashboard")
    .description("Start the Live Telemetry web dashboard to monitor token savings and agent operations")
    .option("-p, --port <port>", "Port to bind HTTP server", (val) => parseInt(val, 10), 3741)
    .option("--no-open", "Do not automatically open the browser")
    .option("--clear", "Clear recorded telemetry history and exit")
    .option("--json", "Output telemetry summary as JSON and exit")
    .action(async (options) => {
      await startDashboardServer({
        port: options.port,
        open: options.open,
        clear: options.clear,
        json: options.json,
      });
    });

  // ==========================================
  // COMMAND: update (Upgrade to latest npm version)
  // ==========================================
  program
    .command("update")
    .description("Update jev-dev-harness to the latest version published on npm")
    .option("-f, --force", "Force reinstall even if already on latest version")
    .action(async (options) => {
      console.log(`\n📦 Checking npm registry for updates (current: v${currentVersion})...\n`);
      try {
        const updateInfo = await checkForUpdates(currentVersion, true);
        if (updateInfo.status === "unavailable" || !updateInfo.latestVersion) {
          console.error(updateInfo.notice);
          process.exitCode = 1;
          return;
        }
        if (!options.force && !updateInfo.updateAvailable) {
          console.log(`✓ No newer stable release available (running v${currentVersion}; npm latest v${updateInfo.latestVersion}).\n`);
          syncAgentUsage();
          return;
        }

        const target = updateInfo.latestVersion ? `jev-dev-harness@${updateInfo.latestVersion}` : "jev-dev-harness@latest";
        console.log(`🚀 Upgrading to ${target}...\n`);
        execSync(`npm install -g ${target} --prefer-online`, { stdio: "inherit" });
        clearUpdateCache();
        syncAgentUsage();
        console.log(`\n🎉 Successfully updated jev-dev-harness to v${updateInfo.latestVersion || "latest"}!\n`);
        console.log("Restart the Jev MCP server in every connected harness and restart the dashboard to load the new version.");
      } catch (err) {
        process.exitCode = 1;
        console.error("\n❌ Failed to update automatically. Try running: npm install -g jev-dev-harness@latest\n");
      }
    });

  // ==========================================
  // COMMAND: version (Check installed and latest version)
  // ==========================================
  program
    .command("version")
    .description("Display currently installed version, latest npm version, and installation details")
    .option("--json", "Output version details as JSON")
    .action(async (options) => {
      await runVersionCommand({ json: options.json });
    });

  // ==========================================
  // COMMAND: tools rank (Tool Pruning & Ranking)
  // ==========================================
  const toolsCommand = program
    .command("tools")
    .description("Tool pruning and intelligent tool calling ranking");

  toolsCommand
    .command("rank")
    .description("Rank and filter tools for a given task, eliminating token bloat")
    .requiredOption("-t, --task <task>", "Task description or objective")
    .option("--tools <path>", "Path to a JSON file containing tool definitions")
    .option("--top <number>", "Maximum number of tools to select", (val) => parseInt(val, 10), 5)
    .option("--threshold <number>", "Minimum score threshold", (val) => parseFloat(val), 0.15)
    .option("--json", "Output machine-readable JSON format", false)
    .option("--no-jev", "Disable Jev semantic evaluation (force deterministic fallback)")
    .option("--platform <platform>", "Originating agent platform (e.g. Codex, Claude, Trae, Antigravity)")
    .action(async (options) => {
      try {
        const result = await withMeasurementRun(undefined, () => rankTools({
          task: options.task,
          toolsJsonPath: options.tools ? path.resolve(options.tools) : undefined,
          top: options.top,
          threshold: options.threshold,
          useJev: options.jev !== false,
          platform: options.platform,
        }), new TelemetryCollector());

        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
          return;
        }

        console.log("\n=======================================================");
        console.log("             JEV TOOL PRUNING & RANKER                ");
        console.log("=======================================================\n");
        console.log(`Task:        ${result.task}`);
        console.log(`Provider:    ${result.metrics.provider || "TypeSafe Jev System One"}`);
        console.log(`Selected:    ${result.selected.length} / ${result.metrics.initialTools} tools (-${result.metrics.reductionPct}%)`);
        console.log("Savings:     not measured (no baseline)\n");

        if (result.selected.length === 0) {
          console.log("  No tools matched the required criteria.\n");
        } else {
          console.log("--- SELECTED TOOLS ---");
          result.selected.forEach((t, i) => {
            const pct = (t.relevanceScore * 100).toFixed(1);
            console.log(`#${i + 1} [${pct}% score] ${t.name}`);
            console.log(`    Reason: ${t.reason}`);
            if (t.closedParams && t.closedParams.length > 0) {
              const cpDesc = t.closedParams.map((cp) => `${cp.name} (${cp.kind})`).join(", ");
              console.log(`    Closed params: [${cpDesc}]`);
            }
          });
          console.log("");
        }

        if (result.pruned.length > 0) {
          console.log(`--- PRUNED TOOLS (${result.pruned.length}) ---`);
          console.log(`  ${result.pruned.slice(0, 10).join(", ")}${result.pruned.length > 10 ? ` ...and ${result.pruned.length - 10} more` : ""}`);
          console.log("");
        }

        console.log("--- METRICS ---");
        console.log(`  Latency: ${result.metrics.latencyMs}ms | Mode: ${result.fallbackUsed ? "Fallback" : "Jev Active"}`);
        console.log("=======================================================\n");
      } catch (err) {
        console.error("Error executing tool ranker:", (err as Error).message);
        process.exit(1);
      }
    });

  // ==========================================
  // COMMAND: proxy (Local Reverse Proxy Gateway)
  // ==========================================
  program
    .command("proxy [target]")
    .description("Start local LLM reverse proxy gateway (codex, claude, opencode, gemini, generic)")
    .option("-p, --port <number>", "Port to listen on", (val) => parseInt(val, 10))
    .option("-u, --upstream <url>", "Upstream base URL")
    .option("--no-routing", "Passthrough only mode (baseline)")
    .option("--include-usage", "Request usage on compatible Chat Completions streams unless explicitly set")
    .option("--usage-metadata <path>", "Task metadata JSON for measured provider responses")
    .option("--usage-output <path>", "Write sanitized agent usage on graceful shutdown")
    .option("--platform <name>", "Label agent usage, e.g. Trae or Antigravity, without changing routing")
    .option("--measurement-run-id <id>", "Previously begun Jev overhead ledger")
    .action(async (target, options) => {
      try {
        const proxy = await startProxyServer({
          target: target || "generic",
          platform: options.platform,
          port: options.port,
          upstreamBaseUrl: options.upstream,
          routing: options.routing !== false,
          includeUsage: options.includeUsage,
          usageMetadata: options.usageMetadata ? JSON.parse(fs.readFileSync(path.resolve(options.usageMetadata), "utf8")) : undefined,
          usageOutputPath: options.usageOutput ? path.resolve(options.usageOutput) : undefined,
          measurementRunId: options.measurementRunId,
        });
        if (options.usageOutput) {
          let closing = false;
          const close = async () => {
            if (closing) return;
            closing = true;
            try { await proxy.close(); }
            catch (err) { console.error("Usage export error:", (err as Error).message); process.exitCode = 1; }
          };
          process.once("SIGINT", close);
          process.once("SIGTERM", close);
        }
      } catch (err) {
        console.error("Error starting proxy gateway:", (err as Error).message);
        process.exit(1);
      }
    });

  // ==========================================
  // COMMAND: doctor (Diagnostics & Health Check)
  // ==========================================
  program
    .command("doctor")
    .description("Verify that Jev is active, test AI connectivity, check MCP configurations and agent rules")
    .option("--init-rules", "Automatically create GEMINI.md, CLAUDE.md, and .cursorrules in current workspace")
    .option("--json", "Output diagnostics as JSON")
    .action(async (options) => {
      await runDoctorCommand({
        initRules: options.initRules,
        json: options.json,
      });
    });

  // ==========================================
  // COMMAND: uninstall / teardown (Clean Removal)
  // ==========================================
  program
    .command("uninstall")
    .alias("teardown")
    .description("Completely remove Jev MCP registrations, git hooks, and ~/.jev-dev configuration")
    .option("--purge", "Purge all configs without confirmation prompt")
    .option("--global", "Also uninstall global npm package")
    .option("--rules", "Also delete agent rule files in current workspace")
    .option("-y, --yes", "Skip interactive confirmation")
    .action(async (options) => {
      await runUninstallCommand({
        purge: options.purge,
        global: options.global,
        rules: options.rules,
        yes: options.yes || options.purge,
      });
    });

  // Bounded update check on completion; never add notices to machine-readable commands.
  program.hook("postAction", async (_thisCommand, actionCommand) => {
    if (
      actionCommand.parent?.name() !== "delegate" &&
      actionCommand.parent?.name() !== "pr" &&
      actionCommand.name() !== "mcp" &&
      actionCommand.name() !== "capture" &&
      actionCommand.name() !== "status" &&
      actionCommand.name() !== "update" &&
      actionCommand.name() !== "setup" &&
      actionCommand.name() !== "version" &&
      !actionCommand.optsWithGlobals().json
    ) {
      try {
        const update = await checkForUpdates(currentVersion);
        printUpdateNotification(update);
      } catch {
        // Silently ignore
      }
    }
  });

  return program;
}

// Keep direct source/compiled invocation working without starting the CLI on import.
// The npm binary owns its own invocation, regardless of the name of its symlink.
function isDirectInvocation(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return fs.realpathSync(entry) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectInvocation()) {
  createCli().parse(process.argv);
}
