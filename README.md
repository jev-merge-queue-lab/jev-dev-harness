<p align="center">
  <img src="./assets/logo.png" alt="Jev Developer Harness Logo" width="220" style="border-radius: 20px; box-shadow: 0 8px 32px rgba(37, 99, 235, 0.25);" />
</p>

<h1 align="center">Jev Developer Harness</h1>

<p align="center">
  <strong>The Ultimate Runtime Safety, Token-Reduction, and Intelligence Harness for AI Coding Agents</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/jev-dev-harness"><img src="https://img.shields.io/npm/v/jev-dev-harness.svg?color=cb3837" alt="npm version" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.8-blue.svg" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Node.js-22+-green.svg" alt="Node" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT" /></a>
  <a href="https://typesafe.ai"><img src="https://img.shields.io/badge/Powered%20By-TypeSafe%20AI%20%2F%20Jev-purple.svg" alt="TypeSafe AI" /></a>
</p>

> **An open-source developer harness and runtime safety toolkit for AI coding agents (Antigravity, Codex, Claude Code, Cursor, VSCode, Aider) powered by TypeSafe AI / Jev.**

---

## 🚀 Why Jev Developer Harness?

Large Language Models (LLMs) are exceptional at generative synthesis and reasoning, but using them for high-volume context filtering, safety guardrails, and patch triage is **slow, expensive, and prone to context window dilution**.

**TypeSafe AI's Jev** is a specialized "System One" decision engine. Rather than generating chat text, it evaluates application state and natural language against typed, calibrated questions (`noul`, `score`, `choice`) with sub-second latency and consistent probabilities.

`jev-dev-harness` bridges the gap between coding agents and codebase safety:

```
                          AI Coding Agent (Codex, Antigravity, Claude Code)
                                              │
         ┌────────────────────────────────────┼────────────────────────────────────┐
         ▼                                    ▼                                    ▼
   [Context Ranker]                   [Tool Call Guard]                    [Patch Reviewer]
  Selects surgical 3-5               Intercepts shell commands            Audits git diffs before
  relevant files (ranked)        with measured latency         commits (secrets, scope, auth)
         │                                    │                                    │
         └────────────────────────────────────┼────────────────────────────────────┘
                                              ▼
                                   [Semantic Linter in CI]
                                 Enforces architectural drift
                                 and safety rules in GitHub PRs
```

---

## 📊 Benchmark & Performance: With vs. Without Jev Harness

How much faster, cheaper, and safer is programming with an AI coding agent (Codex, Antigravity, Claude Code, Cursor) when using `jev-dev-harness`?

<p align="center">
  <img src="docs/images/dashboard-roi-preview.png" alt="Jev Developer Harness ROI & Benchmark Simulator" width="100%" />
</p>

### 💡 Key Benchmarks at a Glance

The following legacy comparison values are hypothetical assumptions, not measured benchmarks or savings. No valid token/cost baseline has been collected.

| Metric | Without Jev (Vanilla Agent) | With Jev Developer Harness | Impact / Savings |
| :--- | :--- | :--- | :--- |
| **Context Tokens / Task** | ~75,000 - 120,000 tokens | 4,200 - 7,800 tokens | **92.4% token cut** |
| **Turnaround Latency** | 25 - 50 seconds | 4 - 8 seconds | **5x faster completion** |
| **Files Loaded into Context**| 35 - 90 files (noise bloat) | 3 - 5 surgical files | **88.2% less pollution** |
| **Command Safety Guard** | None (LLM executes blind) | &lt;1ms deterministic gate | **100% blocks destructive cmds** |
| **Patch & Diff Audit** | Manual or 3-min CI wait | ~750ms System One hook | **Catches secrets & regressions** |
| **Est. Cost (5 devs)** | ~$1,400 / month | ~$107 / month | **$15,500+ / year saved** |

### 📟 Real-Time Terminal Benchmark (`jev-dev compare`)

Run the hypothetical simulation anytime in your terminal with zero install:

```bash
npx -y --package=jev-dev-harness jev-dev compare
```

<p align="center">
  <img src="docs/images/cli-compare-preview.png" alt="Jev CLI Compare Benchmark Terminal" width="100%" />
</p>

---

## ⚡ Key Modules & CLI Commands

Maintainers: see [the release guide](docs/RELEASING.md) for version checks,
Git release tags and publishing to npm `latest`. Release notes are in
[CHANGELOG.md](CHANGELOG.md). The npm badge above reflects the version published
to the npm registry, not the version on `main` or in a GitHub release. A GitHub
release does not by itself publish a package to npm.

| Module / Command | Purpose |
| :--- | :--- |
| `jev-dev version` | Inspects currently installed harness version, latest on npm registry, package path, runtime details, and install type. |
| `jev-dev context rank` | Selects the top 3-5 crucial files for a task, reporting selection counts and validated response usage. |
| `jev-dev guard check` | Intercepts commands in <1ms, categorizing operations into `read-only`, `modify-local`, `destructive-local`, `network`, or `production-sensitive`. |
| `jev-dev patch review` | Fast triage of git diffs before commit/PR. Detects scope creep, credential exposure, database mutations, and missing tests. |
| `jev-dev lint semantic` | Automated architectural drift detection in GitHub Actions CI (prevents UI/database mixing, dangerous migrations, etc.). |
| `jev-dev hooks install` | 1-click installer for git pre-commit safety gate. Blocks commits containing leaked credentials or critical regression risk. |
| `jev-dev mcp` | Standard Model Context Protocol (stdio) exposing all 4 tools to Cursor, Claude Desktop, Antigravity, VS Code. |
| `jev-dev compare` | Hypothetical simulation (not measured telemetry) of token and cost assumptions with vs. without Jev. |
| `jev-dev dashboard` | Real-time web dashboard with SSE streaming, platform origin detection, and interactive ROI simulator. |
| `jev-dev doctor` | System health check: AI connectivity ping, MCP integrations, telemetry status, and auto-generates 7 agent rule files (`--init-rules`). |
| `jev-dev setup` | Configure the global provider and register detected agents. Supports `-y` for non-interactive execution. |
| `jev-dev setup --local` | Configure the current project's `.env`, ignore entries and missing agent rules. |
| `jev-dev provider` | Inspects or switches the active AI provider (`typesafe`, `vercel`, `openrouter`, `offline`) on the fly. |
| `jev-dev update` | 1-click upgrade to the latest npm release, with smart cache eviction and non-blocking notifications. |
| `jev-dev uninstall` | 1-click clean uninstaller. Removes all MCP entries across IDEs, git hooks, rule files, and `~/.jev-dev` data. |

---

## 🔑 Providers: Native TypeSafe, Vercel & OpenRouter

`jev-dev-harness` is designed to be accessible to everyone:

1. **Native TypeSafe AI (Recommended)**:
   * Direct integration with TypeSafe's Jev System One model.
   * Calibrated probabilities, native discrete choices, and extreme low-latency evaluation.
   * 👉 **Generate API Key:** [https://typesafe.ai](https://typesafe.ai) (Dashboard: [https://typesafe.ai/dashboard](https://typesafe.ai/dashboard))
   * Automatically activated when `TYPESAFE_API_KEY` (or `JEV_API_KEY`) is set.
2. **Vercel AI Gateway (Free Tier Credits & Managed)**:
   * Direct access to TypeSafe AI's Jev model through Vercel's managed AI Gateway (`https://ai-gateway.vercel.sh/typesafe`).
   * Takes advantage of Vercel's free credit allowance and free output tokens with zero markup.
   * 👉 **Generate API Key:** [https://vercel.com/d/ai-gateway](https://vercel.com/d/ai-gateway) (Vercel Dashboard → AI Gateway → API Keys)
   * Automatically activated when `AI_GATEWAY_API_KEY` (or `VERCEL_AI_GATEWAY_KEY` / `VERCEL_OIDC_TOKEN`) is configured.
3. **OpenRouter (Native Jev & Explicit LLM Emulation)**:
   * Defaults to `typesafe/jev-1.16` through `/api/v1/systemone`, with runtime validation and a bounded deadline. Existing explicit model settings are preserved.
   * Other explicitly selected models use chat emulation and are labeled separately. Jev failures return deterministic fallback, never a silent model switch.
   * See [native OpenRouter setup, cache, metrics and evaluation](docs/jev/OPENROUTER-NATIVE.md).
   * 👉 **Generate API Key:** [https://openrouter.ai/keys](https://openrouter.ai/keys)
   * Automatically activated when `OPENROUTER_API_KEY` (or keys starting with `sk-or-`) is configured.
4. **Deterministic Offline Fallback**:
   * If offline or no API keys are provided, the harness automatically falls back to regex and heuristic analysis. **Your coding agents are never blocked by API downtime.**

---

## 📦 Installation & Quickstart

### 🚀 1-Minute Interactive Setup Wizard (Recommended)

Configure your API keys (TypeSafe AI or OpenRouter) and automatically register the MCP server with your coding agent (Codex, Antigravity, Claude, Cursor) with a single command:

```bash
# Zero-install interactive wizard:
npx -y --package=jev-dev-harness jev-dev setup

# Or if installed globally:
npm install -g jev-dev-harness
jev-dev setup
```

The wizard guides you through:
1. **Provider Selection:** Native TypeSafe AI (Recommended), Vercel AI Gateway (Free Tier), OpenRouter (native Jev, or an explicitly selected chat model), or Offline mode.
2. **API Key Input:** Securely paste your key (automatically validated with a live connection ping).
3. **Global settings** are saved in `~/.jev-dev/config.json`. You can run setup even from Windows System32 without creating files there. The wizard ignores the current directory's `.env`. Explicit shell variables still apply.
4. **Multi-Agent Auto-Configuration:** Automatically detects and registers the Jev MCP server across all installed coding agents on your machine:
   * **Codex Desktop** (`$CODEX_HOME/config.toml`, default `~/.codex/config.toml`)
   * **Claude Desktop** (`claude_desktop_config.json`)
   * **Antigravity** (`~/.gemini/config/mcp_config.json` and existing legacy profiles)
   * **Cursor** (`~/.cursor/mcp.json`)
   * **Windsurf** (`~/.codeium/windsurf/mcp_config.json`)
   * **Trae** (`~/.trae/mcp.json`)
5. **Usage collection** runs during global setup. Global npm installation and `jev-dev update` also synchronize existing Jev registrations. Restart clients, then review the Codex Stop hook under `/hooks`. An unused legacy Antigravity profile needs no action if the current profile is configured. [See supported sources and opt-out](docs/jev/MULTI-HARNESS-USAGE.md#automatic-collection).

#### Project setup

From the intended project directory, run `jev-dev setup --local` (or `jev-dev init --local`) to update the project's `.env`, ignore `.env` and `.jev-cache.json`, and create missing agent rules. This leaves global settings and client registrations alone. To configure both scopes, run global setup first and then local setup. Provider switches with `jev-dev provider <name>` are global.

Local setup uses project values and your explicit input. It never copies a stored global key into the project. Leave the key blank to avoid storing a new secret there. Keep `.env` out of version control. Run local setup in a writable project directory outside system folders, filesystem roots and the home directory. The wizard refuses linked or Git-tracked `.env` files.

---

### 🔀 Switching AI Providers on the Fly

You can inspect or switch your active provider at any time without losing your saved keys:

```bash
# Check current active provider & live latency:
npx -y --package=jev-dev-harness jev-dev provider

# Switch instantly to Vercel AI Gateway (Free Tier):
npx -y --package=jev-dev-harness jev-dev provider vercel

# Switch back to native TypeSafe AI:
npx -y --package=jev-dev-harness jev-dev provider typesafe

# Switch to OpenRouter or Offline:
npx -y --package=jev-dev-harness jev-dev provider openrouter
npx -y --package=jev-dev-harness jev-dev provider offline

# Or run the full interactive wizard:
npx -y --package=jev-dev-harness jev-dev setup
```

---

### Option 1: Run with npx (No global install)

`npx` downloads `jev-dev-harness` into the npm cache when needed. `--package` selects the npm package, and `jev-dev` is its CLI executable.

```bash
# Interactive setup wizard
npx -y --package=jev-dev-harness jev-dev setup

# Open real-time Live Telemetry web dashboard
npx -y --package=jev-dev-harness jev-dev dashboard

# Live ROI & benchmark comparison
npx -y --package=jev-dev-harness jev-dev compare

# Run CLI commands directly
npx -y --package=jev-dev-harness jev-dev context rank --task "My task"
npx -y --package=jev-dev-harness jev-dev guard check --command "git status"

# Run stdio MCP server directly for agents
npx -y jev-dev-harness
```

### Option 2: Global CLI via npm

```bash
npm install -g jev-dev-harness

# Now available globally anywhere on your system:
jev-dev setup     # Run the setup wizard
jev-dev dashboard # Open live telemetry dashboard
jev-dev compare   # View ROI and benchmarks
jev-dev update    # Upgrade to latest npm version
jev-dev --help    # View all commands
jev-mcp           # Launch the MCP server
```

### Option 3: From Source (Developers & Contributors)

```bash
git clone https://github.com/celolopes/jev-dev-harness.git
cd jev-dev-harness
npm install
npm run build
npm link
```

---

## 🛠️ Usage Guide

### 1. Context Ranker (`context rank`)
Narrow down an entire codebase to the exact files needed for a prompt:

```bash
# Formatted human output
jev-dev context rank --task "Implement JWT authentication token refresh and logout routes" --path .

# Machine-readable JSON (ideal for AI coding agents)
jev-dev context rank --task "Implement JWT authentication" --top 5 --json
```

Output example:
```json
{
  "task": "Implement JWT authentication",
  "selected": [
    {
      "path": "src/auth/jwt.ts",
      "score": 0.94,
      "confidence": 0.92,
      "role": "implementation",
      "reason": "Jev: Crucial (95% match, role: implementation) + heuristic: 92%"
    },
    {
      "path": "tests/auth/jwt.test.ts",
      "score": 0.84,
      "confidence": 0.90,
      "role": "test",
      "reason": "Jev: Highly Relevant (85% match, role: test) + heuristic: 82%"
    }
  ],
  "metrics": {
    "initialCandidates": 240,
    "filteredCandidates": 14,
    "tokensSent": 950,
    "latencyMs": 280
  }
}
```

---

### 2. Tool Call Guard (`guard check`)
Inspect shell commands before execution to prevent accidental file deletion or production outages:

```bash
# Safe read-only inspection -> ALLOWED immediately
jev-dev guard check --command "git status"

# Destructive command -> BLOCKED (Requires confirmation)
jev-dev guard check --command "git reset --hard HEAD~1"

# Production cloud command -> BLOCKED (Critical safety risk)
jev-dev guard check --command "gcloud compute instances delete prod-server"

# Authorize network operations explicitly if intended
jev-dev guard check --command "git push origin main" --allow-network
```

---

### 3. Patch Reviewer (`patch review`)
Audit a patch or git diff before committing:

```bash
# Review uncommitted working tree changes
jev-dev patch review --task "Refactor authentication session handling"

# Review staged changes
jev-dev patch review --staged --task "Fix invoice tax calculation"

# Review a specific commit range
jev-dev patch review --commit-range HEAD~1 --task "Database migration"
```

Output:
```
=======================================================
             JEV PATCH REVIEWER (PHASE 3)             
=======================================================

Task:        Fix invoice tax calculation
Status:      [APPROVED] (Risk Score: 12.0/100)
Diff Stats:  2 file(s), +24 / -3 lines

--- JUDGMENTS BREAKDOWN ---
  Regression Risk:   1.0 / 4.0
  Out Of Scope:      5%
  Modifies Auth:     0%
  Modifies Database: 0%
  Missing Tests:     10%
  Exposes Secrets:   0%
  Confidence:        92%
=======================================================
```

---

### 4. Git Pre-Commit Hook (`hooks install`)
Protect your repository automatically on every `git commit`:

```bash
# Default installation (fail-open: warns and permits commit if CLI is unavailable)
jev-dev hooks install

# Strict security installation (fail-closed: rejects commit if CLI fails to execute)
jev-dev hooks install --policy fail-closed

# Force overwrite existing hook
jev-dev hooks install --force
```

Whenever you run `git commit`, the hook evaluates your staged diff:
* If secrets, private keys, or catastrophic regressions are detected, **the commit is aborted** (`exit 1`).
* If clean, the commit proceeds instantly.
* **Failure Policies**: Defaults to `fail-open` for backward compatibility. Use `--policy fail-closed` or set `JEV_HOOK_FAILURE_POLICY=fail-closed` for strict environments.
* To uninstall: `jev-dev hooks uninstall` (preserves non-Jev user hooks unless `--force` is passed).

---

### 5. Semantic Linter in CI (`lint semantic`)
Prevent architectural drift in pull requests:

```bash
# Run locally over staged changes
jev-dev lint semantic --staged

# Run in advisory mode (report findings without breaking build)
jev-dev lint semantic --commit-range origin/main...HEAD --advisory
```

CLI exit codes are identical with and without `--json`:

| Command | Exit status |
|---|---|
| `patch review` | `2` for `BLOCK_HUMAN_REQUIRED`; `0` for approved or escalated review |
| `guard check` | `1` when denied and confirmation is required; otherwise `0` |
| `lint semantic` | `1` for failed checks; `--advisory` findings retain `0` |

Execution and argument errors return `1` with diagnostics on stderr. JSON result bodies
remain on stdout. From 0.2.14, scripts must handle these nonzero JSON statuses rather than
assuming that parseable JSON implies success. `--commit-range` accepts one Git revision
expression (for example `HEAD~1`, `main..feature` or `origin/main...HEAD`), not Git options
or multiple shell-separated revisions.

#### GitHub Actions Workflow
Install `jev-dev-harness` as a development dependency (`npm install -D jev-dev-harness`) and commit the updated `package.json` and `package-lock.json` so `npm ci` makes the `jev-dev` binary available.
Then add `.github/workflows/jev-lint.yml` to your repository:

```yaml
name: Jev Semantic Linter

on:
  pull_request:
    branches: [main, master]

jobs:
  semantic-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npx jev-dev lint semantic --commit-range origin/main...HEAD --advisory
        env:
          TYPESAFE_API_KEY: ${{ secrets.TYPESAFE_API_KEY }}
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
```

Built-in rules:
* `insecure_secret_handling`: Detects hardcoded secrets, private keys, or leaked tokens.
* `dangerous_migration`: Blocks destructive database operations (`DROP TABLE`, `TRUNCATE`).
* `ui_domain_mixing`: Prevents raw SQL queries inside React / UI components.
* `auth_boundary_change`: Flags changes to authentication and permission guards.
* `manual_generated_edit`: Flags manual edits to auto-generated or compiled code.
* `missing_tests`: Requires automated test coverage for new business logic.

---

## 🔌 Model Context Protocol (MCP) Server

`jev-dev-harness` includes an official Model Context Protocol (MCP) server running over stdio (`@modelcontextprotocol/sdk`). This allows **Cursor**, **Claude Desktop**, **Antigravity**, and any MCP-compatible agent to natively invoke Jev capabilities as first-class tools.

### Available MCP Tools

1. **`jev_rank_context`**: Intelligent context selector that ranks codebase files by relevance for a given task, with factual counts and usage; savings are not measured.
2. **`jev_guard_check`**: Pre-execution security filter that classifies shell commands (`read-only`, `modify-local`, `destructive-local`, `network`, `production-sensitive`) and blocks risky execution.
3. **`jev_review_patch`**: Fast patch auditor that checks git diffs for regressions, scope creep, auth/database modifications, and exposed secrets.
4. **`jev_lint_semantic`**: Semantic architectural linter that tests diffs against modularity, security, and migration rules.

### Running the MCP Server

```bash
# Instant zero-install run via npx:
npx -y jev-dev-harness

# Or if installed globally (`npm i -g jev-dev-harness`):
jev-mcp
```

### Configuration Examples

#### 1. Claude Desktop (`claude_desktop_config.json`)
Add to your Claude Desktop configuration (`%APPDATA%\Claude\claude_desktop_config.json` on Windows or `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS):

```json
{
  "mcpServers": {
    "jev-dev": {
      "command": "npx",
      "args": ["-y", "jev-dev-harness"],
      "env": {
        "TYPESAFE_API_KEY": "your-typesafe-or-openrouter-key"
      }
    }
  }
}
```

#### 2. Cursor (`.cursor/mcp.json`)
Add to `.cursor/mcp.json` in your project root or global Cursor settings:

```json
{
  "mcpServers": {
    "jev-dev": {
      "command": "npx",
      "args": ["-y", "jev-dev-harness"],
      "env": {
        "TYPESAFE_API_KEY": "${env:TYPESAFE_API_KEY}"
      }
    }
  }
}
```

#### 3. Codex Desktop (`config.toml`)
Add to `~/.codex/config.toml` (e.g. `C:\Users\<user>\.codex\config.toml` on Windows):

```toml
[mcp_servers.jev_dev]
command = "npx"
args = ["-y", "jev-dev-harness"]
startup_timeout_sec = 60.0

[mcp_servers.jev_dev.env]
TYPESAFE_API_KEY = "your-typesafe-or-openrouter-key"

[mcp_servers.jev_dev.tools.jev_rank_context]
approval_mode = "approve"

[mcp_servers.jev_dev.tools.jev_guard_check]
approval_mode = "approve"

[mcp_servers.jev_dev.tools.jev_review_patch]
approval_mode = "approve"

[mcp_servers.jev_dev.tools.jev_lint_semantic]
approval_mode = "approve"
```

#### 4. Antigravity Desktop (`mcp_config.json`)
Add to `~/.gemini/antigravity/mcp_config.json`:

```json
{
  "mcpServers": {
    "jev-dev": {
      "command": "npx",
      "args": ["-y", "jev-dev-harness"],
      "env": {
        "TYPESAFE_API_KEY": "your-typesafe-or-openrouter-key"
      }
    }
  }
}
```

---

## 🤖 Integration with AI Coding Agents & Rule Files

`jev-dev-harness` ships with official agent rules and skills for all major coding agents and extensions:

* `jev-context-ranker`: Instructs agents to rank context before loading files.
* `jev-tool-guard`: Instructs agents to verify shell commands before execution.
* `jev-patch-reviewer`: Instructs agents to audit git diffs before completing tasks.

### 📋 Supported IDEs & Agent Rule Files
The harness automatically generates and audits 7 dedicated agent instruction files so that agents adhere strictly to pre-execution checks and efficiency reporting:

| Agent / Extension | Rule File | Purpose |
| :--- | :--- | :--- |
| **Antigravity IDE** | `GEMINI.md` | Injected into Gemini/Antigravity coding sessions |
| **Codex (Desktop & VS Code)** | `CODEX.md` | Injected into Codex agent workspaces |
| **Claude Code** | `CLAUDE.md` | Injected into Claude Code CLI & desktop prompts |
| **VS Code (Cline & Roo Code)** | `.clinerules` | Injected into Cline and Roo Code tasks |
| **Cursor** | `.cursorrules` | Injected into Cursor Composer & chat |
| **Windsurf (Codeium)** | `.windsurfrules` | Injected into Cascade agent prompts |
| **GitHub Copilot (VS Code)** | `.github/copilot-instructions.md` | Injected into Copilot Chat & Agent Mode |

Generate all rules in your project in 1 second:
```bash
jev-dev doctor --init-rules
```

### ⚡ Post-Task Savings & Efficiency Telemetry

Context scans use a cooperative 3000 ms filesystem budget by default. Set
`JEV_SCAN_BUDGET_MS`, pass `--scan-budget-ms` to the CLI, or `scanBudgetMs`
to the MCP tool to change it. `scanPartial` marks a deadline-limited scan;
relevant files may be missing, so supplement it with targeted searches. The
deadline is checked between synchronous filesystem operations, and cannot
interrupt a blocked operation; scoring and model calls have separate timing.

When an AI coding agent (such as **Codex**, **Antigravity**, **Claude Code**, **Cline**, or **Cursor**) invokes `jev_rank_context`, `jev_guard_check`, or `jev_review_patch`, the MCP server automatically returns real-time efficiency metrics (`efficiencyReport`) along with agent instructions. 

Context and tool ranking, guard, review and lint MCP reports show logical calls,
validated responses, token coverage and reported charges. The context CLI also
returns `efficiencyReport` with `--json`. No additional inference is required.

- `reportedCostUsd` only includes provider-reported charges. A reported zero counts.
- `priceEstimate` applies [public TypeSafe rates](https://docs.typesafe.ai/models)
  to native 1.13, 1.14 and 1.16 responses with input tokens and no cost. It uses
  the resolved model, request start time (UTC) and the 1.1× US endpoint rate.
  The Jev 1.16 launch rate is $0.021 per million input tokens through December 31,
  2026, then $0.042. Output is free. `discountVsStandardUsd` compares prices for
  the same input. Gateways, unknown models and custom endpoints receive no estimate.
  Actual charges depend on your account.
- `cacheReuse.originalInputTokens` counts the original input of reused decisions
  with recorded usage. Older entries can lack counters. Reuse adds no new usage.
- `contextEstimate` counts distinct redacted snippets omitted by ranking and
  estimates their size at four Unicode characters per token. A host might never
  have read those snippets. Measured savings require equivalent paired runs.

Run `jev-dev efficiency status` or `jev-dev efficiency status --json` offline
to separate registration from actual Stop events, agent counters, estimates
and the most recent measured comparison. [Interpret the results](docs/jev/MULTI-HARNESS-USAGE.md#checking-collection).

```markdown
### ⚡ Eficiência Jev
- **Contexto:** entradas visitadas, excluindo o conteúdo de diretórios ignorados; candidatos após filtros e avaliados; arquivos selecionados. Entradas não são necessariamente arquivos. Em falha ou timeout, relate o ocorrido sem inventar contagens ou causa.
- **Modelo e uso:** provider/modelo, cache, chamadas novas, tokens reportados e custo com cobertura; uso limitado a respostas validadas, podendo excluir retries e falhas; custo ausente: não informado.
- **Execução:** latência, fallback e motivo quando retornados; verificações executadas com escopo e resultado.
- A economia da tarefa exige uma comparação válida. Separe o consumo do agente, o custo adicional do Jev, os créditos informados e o desconto de tabela.
- Mostre entrada, parcela em cache, saída e total quando disponíveis. Identifique os créditos Standard e o volume dos trechos omitidos como estimativas.
```

### 🌐 Live Telemetry Web Dashboard (`jev-dev dashboard`)

**Usage by agent** groups Jev calls by client automatically.
[Setup and upgrades](docs/jev/MULTI-HARNESS-USAGE.md#automatic-collection)
register Codex and Antigravity Stop hooks. SDK clients can pipe completion counters to
`jev-dev efficiency capture`, and clients with configurable endpoints can use
the local proxy. Check `platformUsage` with `jev-dev dashboard --json`.
The dashboard separates reported credits, Standard estimates and missing data.

For measured comparisons of actual Codex task runs, use `jev-dev efficiency list`
and `jev-dev efficiency compare --manifest comparison.json`, or MCP
`jev_compare_usage`. A complete comparison ledger requires an explicit run ID.
See the [measured usage workflow](docs/jev/MEASURED-USAGE.md); valid baselines and
validation receipts are required. Costs and net usage stay unknown without full
coverage. Original ranking reports do not claim per-task savings automatically.

For Antigravity, TRAE, Cursor, VS Code extensions and other CLIs, use the
[multi-harness usage bridge](docs/jev/MULTI-HARNESS-USAGE.md): provider adapters,
`jev-dev efficiency import`, MCP `jev_import_usage` and optional proxy capture.
Main-agent usage requires an actual export/hook or configurable provider endpoint;
the MCP connection alone cannot measure private client inference.

The dashboard uses the most recently imported pair. Positive differences mean
lower consumption with Jev. The token card includes Jev overhead with a complete
ledger and labels agent-only results otherwise. The cost card requires complete
USD receipts for both runs. Re-importing a pair never multiplies the difference.
The comparison summary shows agent credits when both exports cover all requests
with the same provider and unit.

Launch the live telemetry web dashboard anytime:

```bash
# Launch live dashboard on http://localhost:3741:
npx -y --package=jev-dev-harness jev-dev dashboard

# Or specify a custom port / headless mode:
npx -y --package=jev-dev-harness jev-dev dashboard --port 8790 --no-open

# Output aggregated metrics to JSON (for CI or telemetry tracking):
npx -y --package=jev-dev-harness jev-dev dashboard --json
```

<p align="center">
  <img src="docs/images/dashboard-preview.png" alt="Jev Developer Harness Live Telemetry Web Dashboard" width="100%" />
</p>

**Dashboard Features:**
* 🟢 **Active Telemetry & Protection Banner:** Live connection indicator showing active coding agents (Codex Desktop, Antigravity, Claude Code, Trae, VS Code).
* 🏷️ **Platform Origin Detection & Badges:** Dedicated visual badges displaying which agent/IDE triggered each tool call (Codex, Antigravity, Claude Code, Trae, VS Code Cline/Roo Code, or Terminal CLI).
* 🔄 **Real-Time Cross-Process Sync:** Server-Sent Events (SSE) and file synchronizer (<500ms) with zero latency impact on agent workflows.
* 🌐 **Bilingual Interface (i18n):** Instant toggle between English (`US EN`) and Portuguese (`BR PT`).
* 📊 **Live Key Metrics:** Real-time counters for Agent Ops, unknown savings, reported context usage with coverage, Avg & p95 Latency, Tool Guard Interceptions, and Patch Audits.
* 📈 **Request Distribution & Gate Verdicts:** Visual breakdown of operations handled by Jev across your workspace.
* ⚡ **Live Operations Stream:** Real-time stream displaying every tool call made by your agent with latency, file/tool counts, and security verdicts.
* 🧮 **ROI & Benchmark Simulator:** Integrated team size & pricing calculator using fixed hypothetical assumptions; it is not measured telemetry.

---

## ⚙️ Environment Variables

Create a `.env` file or export environment variables:

| Variable | Description |
| :--- | :--- |
| `TYPESAFE_API_KEY` or `JEV_API_KEY` | Official TypeSafe AI API key (enables native Jev System One). |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway API key (enables TypeSafe Jev via Vercel AI Gateway). |
| `OPENROUTER_API_KEY` | OpenRouter API key (native Jev by default; other explicitly selected models use LLM emulation). |
| `JEV_PROVIDER` | Force provider: `typesafe`, `vercel`, or `openrouter`. |
| `OPENROUTER_MODEL` | Custom OpenRouter model slug (unpinned default: `typesafe/jev-1.16`). |
| `OPENROUTER_EFFORT` | Reasoning effort for supported models (`low`, `medium`, `high`). |

---

## 🧪 Testing

For pull requests targeting the main branch, the required Jev CI check runs the build, type checks, tests, and offline lint.

GitHub Actions runs release metadata checks, typechecking, build, tests and
deterministic semantic lint automatically on pushes and pull requests. These jobs
do not receive provider API secrets; semantic lint uses `--no-jev --advisory`.
The lint findings remain advisory, while build/typecheck/test failures fail CI.

Online Jev evaluation is separate: in **Actions → Jev CI → Run workflow**, select
`main` and explicitly enable `run_online`. It evaluates the last commit only after
the offline checks pass and may consume TypeSafe/OpenRouter API credits. The
option defaults to off; dispatching another branch cannot run the online job.
No workflow publishes to npm.

The repository features comprehensive integration and unit test suites:

```bash
# Run the full Vitest test suite (reports the current test count and results)
npm test

# Run benchmark suite (precision, recall, file selection counts)
npm run bench

# Run TypeScript typecheck
npm run typecheck
```

---

## 🧹 Clean Uninstallation & Teardown

If you ever wish to completely remove `jev-dev-harness` from your machine and coding agents, run:

```bash
# Interactive uninstaller (confirms each step):
jev-dev uninstall

# Or completely purge everything without prompts:
jev-dev uninstall --purge --global --rules
```

**What it cleanly removes:**
* Removes Jev MCP configurations from all IDEs (Codex, Antigravity, Claude, Cursor, Windsurf, Trae, VSCode).
* Removes git pre-commit safety hooks in the local repository.
* Purges the global `~/.jev-dev/` data and telemetry directory.
* Optionally removes workspace agent rule files (`GEMINI.md`, `CLAUDE.md`, `.cursorrules`).
* Optionally uninstalls the global npm package (`npm uninstall -g jev-dev-harness`).

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).


### Jev 1.16 defaults

Harness 0.2.24 selects the following models when no model is configured.
Explicit options, environment variables and matching saved pins keep precedence.
To switch a pinned installation, update the applicable setting and restart its MCP process.

| Provider | Setting | Default | Previous pin |
| --- | --- | --- | --- |
| [TypeSafe](https://docs.typesafe.ai/models) | `TYPESAFE_DEFAULT_MODEL` | `jev-1.16.0` | `jev-1.14.0` |
| [OpenRouter](https://openrouter.ai/typesafe/jev-1.16) | `OPENROUTER_MODEL` | `typesafe/jev-1.16` | `typesafe/jev-1.14` |
| [Vercel](https://vercel.com/changelog/typesafe-ais-jev-1-16-now-available-on-ai-gateway) | `VERCEL_MODEL` | `typesafe-ai/jev-1.16.0` | `typesafe-ai/jev-1.14.0` |

[TypeSafe's changelog](https://docs.typesafe.ai/changelog) describes the 24-month
support period and possible probability changes. Check tuned thresholds against
your cases. Experimental image and long-context options remain off.

In the [December 18 native evaluation](docs/jev/evaluation-jev-1.16-2026-12-18.json)
both versions passed 14/14 synthetic English and Portuguese cases in one run
with 6,182 input and 942 output tokens each. Neither returned charges. This
small sample covers ranking, command and patch decisions. It cannot establish
production accuracy or task savings. The [earlier evaluation](docs/jev/JEV-1.14-EVALUATION.md)
documents the SDK 0.7 migration and the previous comparison.


### Explicit Dot / delegated-task review

A delegated coding task can invoke `jev-dev delegate review --input request.json`
(or stdin) for a bounded, command-only offline advisory receipt. It never executes
or authorizes the operation, calls a remote model, or installs automatic interception.
See [the versioned envelope and handoff contract](docs/jev/DELEGATED-REVIEW.md).

### Experimental Codex handoff pilot

See the [synthetic Antigravity → Codex pilot](docs/jev/CODEX-ORCHESTRATION-PILOT.md). It is opt-in, requires separate terminal approval, and does not change the standard JEV MCP server.
