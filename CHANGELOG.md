# Changelog

## 0.2.25 - 2026-12-18

- Add offline `jev-dev efficiency status` and doctor diagnostics for recent agent counters, Stop delivery, Codex approval records and observed MCP versions. Warn when a running server detects a package replacement.
- Display input, cache reads, output, credit differences and collection times in the dashboard. Estimate omitted context from distinct redacted snippets. Only comparable runs provide measured differences.
- Support opt-in `proxy --include-usage` on compatible Chat Completions streams, including provider routes labeled TRAE.
- Isolate Vitest telemetry and exercise collection and signed savings for Codex, Antigravity and TRAE.

## 0.2.24 - 2026-12-18

- Run `jev-dev setup`, `init` and provider switches globally without importing the working directory's `.env` or creating workspace files. This also works from Windows System32.
- Use `jev-dev setup --local` for project settings, missing agent rules and ignore entries. Keep user credentials and MCP registrations separate. Refuse system directories, unsafe links and Git-tracked `.env` files.
- Identify an unused legacy Antigravity profile as optional when the current profile has Jev.

## 0.2.23 - 2026-12-18

- Use Jev 1.16 for unpinned TypeSafe, OpenRouter and Vercel decisions. Keep explicit model choices and existing cache isolation.
- Show per-tool MCP token coverage, separate native TypeSafe list-price estimates from reported charges, and track the original input of reused ranking decisions.
- Compare explicitly reported agent credits in matching units. Dashboard cards display signed differences from the latest validated comparison, including increases and zeroes.
- Group Jev usage by client and capture agent counters through a Codex Stop hook, SDK completion events or a configured proxy. Show coverage, partial turns and estimated Standard credits separately from reported charges.
- Detect existing Jev clients on global npm installs and upgrades. Share agent discovery with setup, doctor and uninstall. Register Codex and Antigravity Stop hooks where supported. Review the new Codex hook in `/hooks`.
- Restart MCP and dashboard processes after updating. Check application-specific thresholds before switching pinned models.

## 0.2.22 - 2026-12-06

- Add cross-spawn ^7.1.2 as a direct dependency so consumers with a locked lockfile get the fixed version (CVE-2026-137199) when updating jev-dev-harness, instead of staying on the vulnerable 7.0.6 pinned transitively via @modelcontextprotocol/sdk.
- No source code, configuration, or behavior changes.

## 0.2.21 - 2026-12-06

- Update transitive dependency cross-spawn from 7.0.6 to 7.1.2 to fix the Windows batch command injection vulnerability (CVE-2026-137199). The 7.1.0 patch was incomplete; 7.1.2 is the fixed version.
- No source code, configuration, or behavior changes.

## 0.2.20 - 2026-11-30

- Add a separate, opt-in MCP transport preview for the synthetic Antigravity to Codex pilot. It exposes a proposal and a preview result without starting Codex, creating a session, or writing a diff.
- The preview was manually checked on Windows in VS Code and Antigravity Desktop and CLI. The protocol passed automated CI on Windows, macOS, and Linux; macOS client testing was not performed.
- The synthetic Linux-guest runner remains experimental, requires a human terminal approval, and was tested with a fake worker only. This is not a live Gemini to Codex validation. The default JEV MCP entry and configuration are unchanged.

## 0.2.19 - 2026-11-26

- Fix silent CLI startup through extensionless npm executable links on Linux.
- Preserve direct invocation and keep imports free of CLI startup side effects.
- No dependency, configuration, or rule file migration is required.

## 0.2.18 - 2026-11-24

- Normalize IEEE-754 floating-point drift (`roundUsd`) across reported USD sums
  and paired billing comparisons in efficiency reports, telemetry summaries,
  Context Ranker Stage C, agent usage imports, and Jev measurement ledgers.
- Validate `harness`, `model`, and `effort` equivalence across all rollouts in
  multi-rollout `compareUsageRuns` runs rather than checking only the first rollout.
- Preserve TypeSafe SDK 0.7.0, Node.js 22+, Jev 1.14 defaults, conservative
  unknown-usage accounting, and offline delegated review from 0.2.17.

## 0.2.17 - 2026-11-16

- Raise the minimum MCP SDK dependency to 1.32.2 and refresh the lockfile for
  patched transitive dependencies, without using an automatic audit-fix rewrite.
- Move development tests to Vitest 4.1.12 and Vite 6.4.6, retaining the Node 22
  runtime baseline rather than requiring the newer Vite 7/8 minimum.
- Preserve TypeSafe SDK 0.7.0, Jev 1.14 defaults, explicit older model pins and
  the offline, non-authorizing delegated-review bridge from 0.2.16.
- Security audit results describe the resolved dependency graph at validation
  time; they are not a guarantee against all vulnerabilities or reachability.

## 0.2.16 - 2026-11-16

- Add `delegate review`: explicit command-only offline JSON envelopes/receipts for
  delegated coding tasks, with bounded inputs and no execution, authorization,
  remote model call, update lookup or automatic integration.

- Default unpinned TypeSafe, OpenRouter and Vercel configurations to Jev 1.14
  using their provider-specific model IDs. This is an owner-selected default,
  not a claim of superior accuracy from the prior synthetic benchmark.
- Preserve options/environment and same-provider model pins, normalize known
  legacy TypeSafe Jev aliases without advancing their version, and prevent a
  saved model from another provider becoming the selected provider's default.
- Persist TypeSafe/Vercel model choices consistently in setup-generated settings.
  No existing configuration is migrated automatically.
- Keep provider/base URL/model identity in decision caches and retain explicit
  legacy gateway aliases. Historical 1.13/1.14 evaluation records are unchanged.
- Safety Pro Engine RC3 remains independently pinned to harness 0.2.14/0.2.15;
  this release does not update or claim compatibility with its exact gate.

## 0.2.15 — 2026-10-20

### Security

- Enforce conservative confirmation requirement for unknown commands when semantic
  evaluation is unavailable or returns an evaluator fallback. Synthetic fallback scores
  never silently allow unknown commands.
- Preserve meaningful, secret-redacted fallbackReason in guard responses and ensure
  offline evaluation (`useJev: false`) remains consistently protected.
- Known deterministic safe commands (read-only, local modification) and known destructive
  or production-sensitive commands retain their established protections regardless of
  remote provider availability.

### Fixed

- Support explicit failure policies (`fail-open` default for backward compatibility;
  `fail-closed` for strict security environments) in Git pre-commit hooks, with runtime
  override support via `JEV_HOOK_FAILURE_POLICY`.
- Ensure Git pre-commit hook rejects commits on reviewer execution errors under `fail-closed`
  while retaining blocking exit status 2 under all policies.
- Safeguard pre-commit hook installation and uninstallation: preserve existing user-managed
  hooks unless `--force` is specified, support Git worktrees, and resolve `core.hooksPath`
  safely.
- Isolate test fixtures across test suites to operating system temporary directories,
  resolving intermittent Windows `EBUSY` file-locking issues during Git directory cleanup.
- Prevent assertions from being swallowed in temporary repository gitignore tests.

## 0.2.14 — 2026-10-20

### Fixed

- Preserve the existing text-mode exit status in JSON patch review, guard checks
  and semantic lint. Successful and advisory results retain their existing codes.
- Preserve Git revision expressions, including reflog selectors with spaces, as
  a single argument and reject empty, control-character or option-shaped revisions.

### Security

- Remove shell interpolation from shared Git diff extraction used by patch review
  and semantic lint through CLI, MCP and public APIs. Git executes directly with
  argument arrays and an explicit revision/path boundary.
- Keep public API signatures, Node.js 22+, SDK/model dependencies and MIT licensing
  unchanged. See docs/RELEASING.md for JSON automation and revision-input guidance.

## 0.2.13 — 2026-10-15

- Share npm release reasons, declared requirements, release links and restart guidance
  across CLI, dashboard and MCP. Missing release metadata stays explicitly unknown.
- Deduplicate CLI notices across invocations, MCP notices per connection/version and
  dashboard dismissals per running/latest version. Long-lived surfaces check hourly.
- Correct the update cache comparison and keep the timeout active through body reads.
  Failed checks report unavailable, never a fabricated latest version.
- Preserve machine-readable CLI output and the MCP tool's first content block.
  `latestVersion` and version-command `isLatest` are nullable when verification fails.
- Keep SDK 0.7.0, Node.js 22+ and native Jev 1.13.0 unchanged. npm publication remains manual.

## 0.2.12 — 2026-10-15

- Upgrade TypeSafe SDK to 0.7.0 and require Node.js 22+. Preserve uncompressed
  transport during migration and keep images, Box and long-context features disabled.
- Pin the native default to jev-1.13.0; retain explicit model overrides and existing
  OpenRouter/Vercel IDs. Do not promote the Jev 1.14 preview automatically.
- Accept null token counters without discarding valid decisions. Preserve unknown
  totals and per-direction coverage in telemetry, reports, dashboard and ledgers;
  missing usage blocks net token comparisons while reported cost stays independent.
- Add an opt-in reproducible PT/EN model evaluation and its sanitized live evidence.
  Both models passed 42/42 synthetic checks; this is not a production acceptance
  test, cost comparison or measured task-savings baseline.

## 0.2.11 — 2026-09-30

- Add shared agent usage imports/comparisons for Antigravity, TRAE, Cursor,
  VS Code extensions and CLI exporters, with explicit source/coverage.
- Normalize OpenAI, Anthropic cache, Gemini thinking and Cursor event usage;
  preserve unknown breakdowns/costs and reject duplicate or overlapping requests.
- Add MCP `jev_import_usage`, CLI `efficiency import`, public export APIs and
  optional proxy JSON/SSE capture without retaining prompts or changing response bytes.
- Preserve Codex manifest compatibility; document hook/export setup and native
  integration limits instead of claiming universal automatic capture.

## 0.2.10 — 2026-09-30

- Add offline Codex rollout discovery/import and paired usage comparisons with
  exact cumulative counters, cache/reasoning breakdowns, source fingerprints and
  validation receipts. Unknown overhead/cost stays unknown; negative deltas remain.
- Add opt-in run-scoped Jev usage ledgers across model calls, the CLI efficiency
  workflow and MCP `jev_compare_usage`. No prompts or credentials in ledgers.
- Show the latest comparison separately in the dashboard without accumulating
  comparisons as proven savings. See `docs/jev/MEASURED-USAGE.md` for coverage,
  declared conditions, billing receipts and baseline setup.

## 0.2.9 — 2026-09-30

- Replace synthetic token/dollar savings with factual context counts, cache reuse,
  new logical model calls, validated response usage, cost coverage and fallback.
- Stop accumulating heuristic estimates as savings in telemetry and dashboard.
  Legacy events remain readable; unknown savings/cost are not zero.
- Correct MCP agent instructions and installed rule templates: only report audits
  actually executed. Tool pruning and proxy routing no longer invent token savings.
- Preserve native transport, ranking, cache keys and fallback behavior. See
  `docs/RELEASING.md` for the v2 efficiency contract and installed-rule migration.

## 0.2.8 — 2026-09-30

- Default new OpenRouter configurations to native `typesafe/jev-1.13` decisions.
- Validate Noul, Choice and Score responses before use or caching; reject missing confidence.
- Bound request and context-ranking deadlines, concurrency and retry behavior; use deterministic fallback on failures.
- Isolate decision caches by provider, model, question contract and candidate metadata.
- Report actual models, native/emulation modes and provider-reported cost coverage.
- Synchronize package and lockfile versions; advertise the package version in MCP.
- Add release checks, rebuild before packing, and document Git tags and npm `latest` publication.

Live cost/latency benchmarks and the Finainteli integration are separate work.
