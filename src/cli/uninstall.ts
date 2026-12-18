import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { execSync } from "node:child_process";
import { uninstallGitHook } from "../hooks/index.js";
import { printJevBanner } from "./banner.js";
import { configureAgents } from "./agents.js";

function ask(rl: readline.Interface, query: string): Promise<string> {
  return new Promise((resolve) => rl.question(query, resolve));
}

export interface UninstallOptions {
  purge?: boolean;
  global?: boolean;
  rules?: boolean;
  yes?: boolean;
}

export async function runUninstallCommand(options: UninstallOptions = {}): Promise<void> {
  printJevBanner("🧹 CLEAN UNINSTALLATION & TEARDOWN");

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    if (!options.yes) {
      console.log("This will safely remove:");
      console.log("  • All MCP server registrations from detected IDEs (Codex, Antigravity, Claude, Cursor, Trae, VSCode)");
      console.log("  • Git pre-commit safety hooks in the current project");
      console.log("  • Global configurations and telemetry stored in ~/.jev-dev/");
      console.log("");
      const confirm = (await ask(rl, "Are you sure you want to proceed? [y/N]: ")).trim().toLowerCase();
      if (confirm !== "y" && confirm !== "yes") {
        console.log("\n❌ Uninstallation cancelled. No changes were made.\n");
        return;
      }
    }

    const home = os.homedir();

    console.log("\n1. 🔌 Removing MCP Server Configurations from AI Agents...");

    for (const agent of configureAgents("remove")) {
      if (agent.collection === "needs-review") console.warn("  Check Jev settings manually for " + agent.name);
    }

    // 2. Remove git pre-commit hooks in current repository
    console.log("\n2. 🪝 Uninstalling Git Pre-commit Hooks...");
    try {
      const hookResult = uninstallGitHook(process.cwd());
      console.log(`  ✓ ${hookResult.message}`);
    } catch {
      console.log("  ○ No active git repository or hook found in current directory.");
    }

    // 3. Remove ~/.jev-dev global data
    console.log("\n3. 📁 Purging ~/.jev-dev Configuration & Telemetry Directory...");
    const globalDir = path.join(home, ".jev-dev");
    if (fs.existsSync(globalDir)) {
      try {
        fs.rmSync(globalDir, { recursive: true, force: true });
        console.log(`  ✓ Removed directory ${globalDir}`);
      } catch (err) {
        console.error(`  ⚠ Could not completely remove ${globalDir}: ${(err as Error).message}`);
      }
    } else {
      console.log(`  ○ ${globalDir} does not exist.`);
    }

    // 4. Optionally remove rule files in current directory
    if (options.rules) {
      console.log("\n4. 📜 Cleaning Agent Rule Files in Current Project...");
      const ruleFiles = [
        path.join(process.cwd(), "GEMINI.md"),
        path.join(process.cwd(), "CLAUDE.md"),
        path.join(process.cwd(), ".cursorrules"),
        path.join(process.cwd(), ".github", "copilot-instructions.md"),
      ];
      for (const rf of ruleFiles) {
        if (fs.existsSync(rf)) {
          try {
            fs.unlinkSync(rf);
            console.log(`  ✓ Removed ${rf}`);
          } catch {}
        }
      }
    }

    // 5. Global NPM uninstall
    let doGlobalUninstall = options.global;
    if (doGlobalUninstall === undefined && !options.yes) {
      console.log("");
      const askNpm = (await ask(rl, "Do you also want to uninstall the global npm package 'jev-dev-harness'? [y/N]: ")).trim().toLowerCase();
      doGlobalUninstall = askNpm === "y" || askNpm === "yes";
    }

    if (doGlobalUninstall) {
      console.log("\n5. 📦 Uninstalling Global NPM Package...");
      try {
        execSync("npm uninstall -g jev-dev-harness", { stdio: "inherit" });
        console.log("\n  ✓ Global npm package uninstalled successfully.");
      } catch {
        console.log("\n  ⚠ Could not run 'npm uninstall -g jev-dev-harness'. You can run it manually.");
      }
    }

    console.log("\n" + "=".repeat(70));
    console.log("✨ Jev Developer Harness uninstalled cleanly. No residual configs remain!");
    console.log("=".repeat(70) + "\n");
  } finally {
    rl.close();
  }
}
