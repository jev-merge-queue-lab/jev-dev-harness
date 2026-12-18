import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { SafeJevClient, noul, DEFAULT_JEV_MODELS, normalizeTypeSafeModel } from "../shared/typesafe-client.js";
import { LocalSetupError, readProjectSettings, saveProjectSettings } from "./setup-local.js";
import { syncAgentUsage } from "./agents.js";
import { readSettings, saveSettings } from "./settings-file.js";

function ask(rl: readline.Interface, query: string): Promise<string> {
  return new Promise((resolve) => rl.question(query, resolve));
}

export interface SetupOptions {
  provider?: "typesafe" | "vercel" | "openrouter" | "offline";
  key?: string;
  model?: string;
  nonInteractive?: boolean;
  local?: boolean;
}

interface GlobalSettings {
  provider?: SetupOptions["provider"];
  model?: string;
  apiKey?: string;
  keys?: Record<string, string>;
}

function parseGlobalSettings(before?: string): GlobalSettings {
  if (before === undefined) return {};
  const parsed = JSON.parse(before.replace(/^\uFEFF/, ""));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
      (parsed.keys !== undefined && (!parsed.keys || typeof parsed.keys !== "object" || Array.isArray(parsed.keys)))) {
    throw new Error("Invalid global configuration");
  }
  return parsed;
}

export async function runSetupWizard(options: SetupOptions = {}): Promise<void> {
  console.log("\n" + "=".repeat(78));
  console.log("       🔮 JEV DEVELOPER HARNESS — INTERACTIVE SETUP & CONFIGURATION WIZARD     ");
  console.log("=".repeat(78) + "\n");

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    const project = options.local ? readProjectSettings() : undefined;
    const globalConfigFile = path.join(os.homedir(), ".jev-dev", "config.json");
    const before = project ? undefined : readSettings(globalConfigFile);
    const existingGlobal = parseGlobalSettings(before);
    const env = project?.values ?? process.env;
    console.log(project ? "Project setup in " + project.dir : "Global setup for this user. Use --local for project files.");
    let provider = options.provider;

    if (!provider && !options.nonInteractive) {
      console.log("Select your primary AI Provider for Jev System One:");
      console.log("  [1] Native TypeSafe AI (Recommended — ultra-fast native System One models)");
      console.log("      🔗 Generate key: https://typesafe.ai (Dashboard: https://typesafe.ai/dashboard)");
      console.log("  [2] Vercel AI Gateway (Free Tier credits — access TypeSafe Jev via Vercel)");
      console.log("      🔗 Generate key: https://vercel.com/d/ai-gateway (Dashboard: https://vercel.com/dashboard)");
      console.log("  [3] OpenRouter (Native Jev; optional explicit LLM emulation)");
      console.log("      🔗 Generate key: https://openrouter.ai/keys (or https://openrouter.ai)");
      console.log("  [4] Offline / Deterministic Only (Heuristics & regex — no API key needed)\n");

      const choice = (await ask(rl, "Enter choice [1-4] (default: 1): ")).trim();
      if (choice === "2") {
        provider = "vercel";
      } else if (choice === "3") {
        provider = "openrouter";
      } else if (choice === "4") {
        provider = "offline";
      } else {
        provider = "typesafe";
      }
    } else if (!provider) {
      provider = "typesafe";
    }

    if (!["typesafe", "openrouter", "vercel", "offline"].includes(provider)) {
      console.error("Unknown provider. Choose typesafe, openrouter, vercel or offline.");
      process.exitCode = 1;
      return;
    }

    const existingTypeSafeKey = existingGlobal.keys?.typesafe ||
      (existingGlobal.provider === "typesafe" ? existingGlobal.apiKey : undefined) ||
      env.TYPESAFE_API_KEY || env.JEV_API_KEY;
    const existingVercelKey = existingGlobal.keys?.vercel ||
      (existingGlobal.provider === "vercel" ? existingGlobal.apiKey : undefined) ||
      env.AI_GATEWAY_API_KEY || env.VERCEL_AI_GATEWAY_KEY;
    const existingOpenRouterKey = existingGlobal.keys?.openrouter ||
      (existingGlobal.provider === "openrouter" ? existingGlobal.apiKey : undefined) ||
      env.OPENROUTER_API_KEY;

    let apiKey = options.key;
    let model = options.model;

    if (provider === "typesafe") {
      if (!apiKey && !options.nonInteractive) {
        console.log("\n🔑 TypeSafe AI Configuration:");
        console.log("  📌 How to generate your API key:");
        console.log("     1. Visit:     👉 https://typesafe.ai");
        console.log("     2. Dashboard: 👉 https://typesafe.ai/dashboard");
        if (existingTypeSafeKey) {
          const masked = existingTypeSafeKey.slice(0, 4) + "..." + existingTypeSafeKey.slice(-4);
          const input = (await ask(rl, `     (Existing key: ${masked}) - Press Enter to keep or paste new: `)).trim();
          apiKey = input || existingTypeSafeKey;
        } else {
          console.log("     3. Copy your key and paste it below:\n");
          apiKey = (await ask(rl, "Paste your TYPESAFE_API_KEY (or press Enter to skip): ")).trim();
        }
      } else if (!apiKey && existingTypeSafeKey) {
        apiKey = existingTypeSafeKey;
      }
    } else if (provider === "vercel") {
      if (!apiKey && !options.nonInteractive) {
        console.log("\n🔑 Vercel AI Gateway Configuration (Free Tier Credits):");
        console.log("  📌 How to generate your API key:");
        console.log("     1. Visit:     👉 https://vercel.com/d/ai-gateway");
        console.log("     2. Dashboard: 👉 https://vercel.com/dashboard (AI Gateway → API Keys)");
        if (existingVercelKey) {
          const masked = existingVercelKey.slice(0, 4) + "..." + existingVercelKey.slice(-4);
          const input = (await ask(rl, `     (Existing key: ${masked}) - Press Enter to keep or paste new: `)).trim();
          apiKey = input || existingVercelKey;
        } else {
          console.log("     3. Copy your key and paste it below:\n");
          apiKey = (await ask(rl, "Paste your AI_GATEWAY_API_KEY (or press Enter to skip): ")).trim();
        }
      } else if (!apiKey && existingVercelKey) {
        apiKey = existingVercelKey;
      }
    } else if (provider === "openrouter") {
      if (!apiKey && !options.nonInteractive) {
        console.log("\n🔑 OpenRouter / OpenCode Configuration:");
        console.log("  📌 How to generate your API key:");
        console.log("     1. Visit:     👉 https://openrouter.ai/keys");
        console.log("     2. Website:   👉 https://openrouter.ai");
        if (existingOpenRouterKey) {
          const masked = existingOpenRouterKey.slice(0, 4) + "..." + existingOpenRouterKey.slice(-4);
          const input = (await ask(rl, `     (Existing key: ${masked}) - Press Enter to keep or paste new: `)).trim();
          apiKey = input || existingOpenRouterKey;
        } else {
          console.log("     3. Click 'Create Key' and paste it below:\n");
          apiKey = (await ask(rl, "Paste your OPENROUTER_API_KEY (or press Enter to skip): ")).trim();
        }
      } else if (!apiKey && existingOpenRouterKey) {
        apiKey = existingOpenRouterKey;
      }

      const defaultModel = env.OPENROUTER_MODEL
        || env.TYPESAFE_DEFAULT_MODEL
        || (existingGlobal.provider === "openrouter" ? existingGlobal.model : undefined) || DEFAULT_JEV_MODELS.openrouter;
      if (!model && !options.nonInteractive) {
        console.log(`\n🤖 Target Model for System One judgments (default: ${defaultModel})`);
        console.log(`   Native: ${DEFAULT_JEV_MODELS.openrouter}. Non-Jev models use uncalibrated LLM emulation.`);
        const modelInput = (
          await ask(rl, `Enter model slug (default: ${defaultModel}): `)
        ).trim();
        model = modelInput || defaultModel;
      } else if (!model) {
        model = defaultModel;
      }
    }

    // Preserve explicit model options/environment and only reuse matching-provider pins.
    if (provider === "typesafe") {
      model = normalizeTypeSafeModel(model || env.TYPESAFE_DEFAULT_MODEL || (existingGlobal.provider === provider ? existingGlobal.model : undefined) || DEFAULT_JEV_MODELS.typesafe);
    } else if (provider === "vercel") {
      model = model || env.VERCEL_MODEL || env.TYPESAFE_DEFAULT_MODEL || (existingGlobal.provider === provider ? existingGlobal.model : undefined) || DEFAULT_JEV_MODELS.vercel;
    }

    // Save configurations
    console.log("\n💾 Saving Configurations...");

    const settings: Record<string, string> = { JEV_PROVIDER: provider };
    if (provider === "typesafe") {
      if (apiKey) settings.TYPESAFE_API_KEY = apiKey;
      if (model) settings.TYPESAFE_DEFAULT_MODEL = model;
    } else if (provider === "vercel") {
      if (apiKey) settings.AI_GATEWAY_API_KEY = apiKey;
      if (model) settings.VERCEL_MODEL = model;
    } else if (provider === "openrouter") {
      if (apiKey) settings.OPENROUTER_API_KEY = apiKey;
      if (model) settings.OPENROUTER_MODEL = model;
    }

    if (project) {
      saveProjectSettings(project, settings);
    } else {
      const keys = { ...existingGlobal.keys };
      if (existingTypeSafeKey) keys.typesafe = existingTypeSafeKey;
      if (existingVercelKey) keys.vercel = existingVercelKey;
      if (existingOpenRouterKey) keys.openrouter = existingOpenRouterKey;
      if (apiKey && provider !== "offline") keys[provider] = apiKey;

      const globalData = {
        ...existingGlobal, provider, keys,
        apiKey: provider === "offline" ? undefined : apiKey || keys[provider],
        model: model || (existingGlobal.provider === provider ? existingGlobal.model : undefined),
        updatedAt: new Date().toISOString(),
      };
      fs.mkdirSync(path.dirname(globalConfigFile), { recursive: true, mode: 0o700 });
      saveSettings(globalConfigFile, before, JSON.stringify(globalData, null, 2));
      console.log("  ✓ Saved global config at " + globalConfigFile);
      console.log("\n🤖 Detecting and Configuring AI Coding Agents...");
      syncAgentUsage(settings);
    }

    if (apiKey && provider !== "offline") {
      console.log("\n🧪 Testing Live API Connection...");
      try {
        const testClient = new SafeJevClient({
          provider,
          apiKey,
          defaultModel: model,
          timeoutMs: 5000,
        });

        const testRes = await testClient.systemOne(
          { test: "connection-check" },
          { is_ready: noul("Is the service ready?") }
        );

        if (testRes.ok) {
          console.log(`  ✓ Connection SUCCESSFUL! Provider active: ${testRes.provider || provider}`);
        } else {
          console.log(`  ℹ Note: Test call returned fallback (${testRes.reason}). The harness will safely use deterministic heuristics when needed.`);
        }
      } catch (err) {
        console.log(`  ℹ Note: Could not complete live test (${(err as Error).message}). Fallback heuristics remain active.`);
      }
    }

    if (!apiKey && provider !== "offline") {
      console.log("\n💡 Skipped entering an API key for now? You can generate one anytime at:");
      console.log("  • TypeSafe AI:       👉 https://typesafe.ai (Dashboard: https://typesafe.ai/dashboard)");
      console.log("  • Vercel AI Gateway: 👉 https://vercel.com/d/ai-gateway (Free Tier credits)");
      console.log("  • OpenRouter:        👉 https://openrouter.ai/keys (Website: https://openrouter.ai)");
      console.log(project ? "  Run jev-dev setup --local again in this project." : "  Run jev-dev setup again.");
    }

    console.log("\n" + "=".repeat(78));
    console.log("🎉 Setup complete! Next steps:");
    console.log("  • Run live benchmark comparison: npx -y jev-dev compare");
    console.log("  • Rank context for a task:       npx -y jev-dev context rank --task \"your task\"");
    console.log("  • Check command safety:          npx -y jev-dev guard check --command \"git status\"");
    console.log("  • Start stdio MCP server:        npx -y jev-dev-harness");
    console.log("=".repeat(78) + "\n");
  } catch (error) {
    const message = error instanceof LocalSetupError ? error.message : options.local
      ? "Check project permissions, Git status and regular .env and .gitignore files."
      : "Check permissions and the contents of ~/.jev-dev/config.json.";
    console.error("Setup failed. " + message);
    process.exitCode = 1;
  } finally {
    rl.close();
  }
}
