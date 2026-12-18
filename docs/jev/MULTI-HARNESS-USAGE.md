# Measured usage across harnesses

Jev measures its own calls in every MCP/CLI integration. Main-agent consumption
requires counters from the host or provider. MCP alone cannot observe private
client inference.

## Supported data routes

| Client | Implemented route | External setup required |
| --- | --- | --- |
| Codex | Automatic Stop hook, active-turn snapshot and completed rollout import | Review the new hook under `/hooks` |
| Antigravity | Automatic Stop hook for local transcripts, SDK turn adapter, Gemini bridge or provider proxy | App, CLI or IDE must expose counters. The SDK adapter is optional |
| Cursor | Exported `cursor-event` adapter; common bridge/proxy | API access, stable request IDs, conversation/task filtering and all pages; no undocumented CSV parser |
| TRAE | Common export bridge/provider proxy | Actual reported usage source or configurable BYOK endpoint; no private log parser |
| VS Code/extensions | Library/MCP/CLI bridge and provider proxy | Wire provider completion hook; text-only APIs cannot supply measured usage |
| Other CLIs | OpenAI Chat/Responses, Anthropic and Gemini adapters | Export each real request, including workers/retries; or configure endpoint |

Native editor smoke tests were not run. Tests cover exports, normalization,
CLI/MCP entry points and local HTTP JSON/SSE forwarding. Closed services without
exports/configurable endpoints remain unknown. Quota percentages, tokenizers and
nominal price tables are not converted into measured tokens or bills.

## Automatic collection

Run `jev-dev setup` once on a new installation. It detects supported profiles,
registers Jev and configures local collection. A direct global npm install
with lifecycle scripts enabled and `jev-dev update` also synchronize existing
Jev registrations. The update command checks settings even when the installed
version is current. Local dependency installs, npx cache fills and CI skip the
postinstall synchronization. No automatic proxy, account login or billing
change is involved.

Restart the clients and dashboard. Check `mcpAgents` in `jev-dev doctor --json`.
`codex-stop` and `antigravity-stop` indicate registered hooks. Verify actual
receipt after a turn in the dashboard. `jev-only` covers Jev's calls and may
require a separate provider source for host usage. Review `needs-review`
profiles for invalid or conflicting settings. Disabled registrations stay
disabled. A missing registration can be added by running setup once for all
detected clients.

The user-level hooks observe turns even if no Jev tool ran in the turn.
Set `JEV_AUTO_CONFIGURE_USAGE=0` before installation, setup or update to skip
automatic hook registration. This leaves existing hooks in place. Individual
host controls can disable them. Jev uninstall removes matching generated hooks.
Use the same local telemetry file for all clients you want to monitor
(default `~/.jev-dev/telemetry.jsonl`, override `JEV_TELEMETRY_FILE`).

Check **Usage by agent** or `jev-dev dashboard --json` → `platformUsage.rows`.
The last 1,000 telemetry events are grouped by client, source, provider and
credit unit. A dash or null means unknown. Zero is a reported value. Sources
can overlap, so avoid adding SDK, proxy and Codex rows together. The capture
command stores counters and a hash of the request identity locally. It makes
no model call and discards transcript text, paths and raw request IDs.
These observations alone cannot establish savings or replace a paired run.

### Checking collection

Run `jev-dev efficiency status --json` for an offline inspection. It reads
settings and the latest 1,000 events without a model request or an update check.
`doctor --json` also includes `usageDiagnostics`. Doctor retains its normal connectivity test.

- `collection` describes configuration. `lastStopAt` records receipt of a native Stop event.
  A partial Codex ranking snapshot or provider response alone cannot establish Stop delivery.
- `lastAttemptAt` can be newer than `lastCollectedAt`. An empty transcript or
  missing provider usage leaves the most recent valid `lastSample` in place.
  Timestamps reflect local observation. Profiles of the same platform share history.
- `hookTrust` checks the [Codex state entry](https://github.com/openai/codex/blob/main/codex-rs/app-server/tests/suite/v2/hooks_list.rs)
  for the exact Stop group and handler. A saved approval can become stale.
  Only Codex validates its hash. Review `/hooks` after changes. Jev never grants trust.
- `lastMcp` records a version observation since 0.2.25. If the loaded package
  differs from disk the server returns a restart notice. Older builds do not
  report a version here. Restart the client and invoke Jev again to confirm.
- Platform totals include cached reads in input. Coverage is shown per counter.
  Credits from the provider and Codex Standard estimates have different meanings.
  Latest ranking estimates use distinct nonempty redacted Stage B snippets,
  excluding any text also selected. They assume four Unicode code points per token
  and reading every candidate snippet. Partial scans only cover observed candidates.
  No snippet text is added to telemetry.
- `latestComparison` belongs to its own task and harness. Positive deltas mean
  lower consumption with Jev. Negative deltas mean higher consumption.
  A complete Jev ledger is required for net tokens, comparable provider units
  for credits and complete receipts for USD. Missing evidence stays null.

For a TRAE configuration that supports a custom provider endpoint, route only the
intended client through the local proxy. Set the upstream to your provider's trusted origin.

```sh
jev-dev proxy generic --platform Trae --no-routing --include-usage --upstream https://api.openai.com
```

The optional flag requests a [final usage chunk](https://developers.openai.com/api/reference/resources/chat/subresources/completions/streaming-events/)
for streaming Chat Completions. It preserves explicit settings, including false.
Enable it only for compatible providers. Both the client and provider must support
the route. A missing chunk stays unknown. The proxy does not read private TRAE logs,
change the client endpoint or convert BYOK tokens into subscription debits.

### Codex

Jev registers an [MCP tool hook](https://learn.chatgpt.com/docs/hooks) in
`$CODEX_HOME/hooks.json` (normally `~/.codex/hooks.json`). Codex requires
review of the new hook through `/hooks`. It calls `jev_capture_codex_usage` on
the connected Jev MCP server with the session ID, turn ID and transcript path.
Existing `jev-dev efficiency capture` command hooks are recognized. Inline
hooks and conflicting definitions are left for review. Explicitly disabled
hooks and `JEV_CODEX_USAGE="0"` are respected.

The hook reads only the referenced local rollout under the Codex sessions
directory and checks the session and turn IDs. Each turn uses a difference of
cumulative counters, counting cached input and reasoning only once. A Stop
before `task_complete` remains partial. Setup adds `JEV_CODEX_USAGE=1`
to the Jev MCP environment. Where Codex also supplies
`CODEX_THREAD_ID`, MCP context ranking and `context rank --json` can return
`efficiencyReport.agentUsage`. The newest observation replaces earlier ones
for that turn in the dashboard. Missing or inconsistent counters are rejected.

`standardCredits` uses [Codex Standard rates](https://learn.chatgpt.com/docs/pricing)
as of 2026-12-18 for recognized models. It estimates uncached input, cached
input and output separately. Speed, plan and billing adjustments can change
actual charges. Balances and rate limits never count as debits.

### Antigravity

The [native Stop hook](https://antigravity.google/docs/hooks/) is registered
in `~/.gemini/config/hooks.json` alongside other hooks. It runs the installed
CLI with absolute paths. Keep that installation available. The collector
accepts only the matching conversation's local `transcript.jsonl` under the
documented App, CLI and IDE directories. It uses the latest explicit user
turn and one completed planner response per step index. In the observed App
and CLI format, `input_tokens` excludes `cache_read_tokens`. The collector
adds them once, then includes `output_tokens`. These fields are version
dependent. Missing counters stay unknown, incomplete coverage is flagged and
no debit is inferred from transcript tokens. Where a client omits counters,
the SDK or provider can supply an independent usage source.

### SDKs and completion hooks

Send one JSON event on stdin to `jev-dev efficiency capture --platform NAME`
after the final response. Keep a stable unique ID per request or SDK turn,
including separate attempts. Repeated events with the same ID, source, client
and provider replace earlier observations. Optional `costUsd` and
`credits` must come from explicit charges. Example payload for an extension
that receives both counters and credits from its provider

```json
{"requestId":"call-42","provider":"example","format":"openai-responses","usage":{"input_tokens":100,"output_tokens":20,"total_tokens":120},"credits":{"unit":"request-credit","amount":0.5}}
```

For the [Antigravity SDK](https://antigravity.google/docs/sdk/observability/),
call this function once after consuming the response stream. Supply your
application's unique turn ID. The SDK reports usage for the whole turn.

```python
import json
import subprocess

def capture_turn(response, turn_id):
    usage = response.usage_metadata
    fields = ("prompt_token_count", "cached_content_token_count",
              "candidates_token_count", "thoughts_token_count", "total_token_count")
    event = dict(requestId=turn_id, provider="google", format="antigravity-sdk",
                 usage={k: getattr(usage, k, None) for k in fields} if usage else None)
    subprocess.run(["jev-dev", "efficiency", "capture", "--platform", "Antigravity"],
                   input=json.dumps(event), text=True, capture_output=True, check=True)
```

The [IDE hook contract](https://antigravity.google/docs/hooks/) does not
guarantee these SDK counters. Keep usage unknown if only transcript text or
an account balance is available.

### TRAE and other clients with a configurable provider

For a client that permits a custom API endpoint, run the following with your
approved provider origin. Point the client at `http://127.0.0.1:8790` and keep
the original API path. The proxy forwards the client's requests and credentials
to that provider. Keep it running while the client uses the endpoint.

```sh
jev-dev proxy generic --platform Trae --port 8790 --upstream https://your-provider.example --no-routing
```

The proxy observes supported JSON/SSE usage automatically without a comparison
manifest. Enable usage in the client if required. It accepts the bridge's
`usage.credits` object with `unit` and `amount` when supplied. Many providers
omit it. Closed endpoints without usage events can show Jev calls only.

## Common export contract

Illustrative structure; numbers below are not measurements of your task:

```json
{
  "schemaVersion": 1, "kind": "agent_usage", "harness": "vscode-extension",
  "sessionId": "independent-chat-id", "turnId": "task-interval-id",
  "initialRevision": "exact-starting-commit", "model": "actual-model",
  "effort": "actual-reasoning-configuration",
  "startedAt": "2026-09-30T10:00:00Z", "endedAt": "2026-09-30T10:01:00Z",
  "status": "completed", "coverage": "partial",
  "includesJevUsage": false, "jevCallsObserved": true,
  "events": [{
    "requestId": "actual-provider-request-id", "provider": "actual-provider",
    "credits": { "unit": "plan-a", "amount": 0.25 },
    "format": "openai-responses",
    "usage": { "input_tokens": 100, "output_tokens": 20, "total_tokens": 120 }
  }]
}
```

Record **one final usage per actual request**, never per stream chunk. Preserve
stable IDs on reimport. Convert cumulative session snapshots to interval
differences at the source, not sums. Record each retry with its own ID; attempts
with no usage must use `usage: null`. Split intervals using different models.

`coverage: complete` declares that all agent/worker/retry requests are included.
Partial coverage or missing totals blocks a task token difference. Reported
subtotals remain separately labeled. Missing cache, reasoning or cost stays null.
`includesJevUsage` must be false: Jev overhead is collected separately. Keep
harness, model, effort, initial commit, environment and validation equivalent.

Usage formats:

- `openai-chat` / `openai-responses`: the reported `usage` object; cache/reasoning
  are subsets of primary input/output, never added again.
- `anthropic`: reported `usage`; total input adds uncached input, cache reads and
  writes. Absent cache counters leave total input unknown.
- `gemini`: REST `usageMetadata` in camelCase. Total includes thinking;
  contradictory totals or nonzero tool-use prompt counters require an explicit
  normalized breakdown. Map SDK snake_case fields explicitly.
- `antigravity-sdk`: final turn `usage_metadata` in snake_case.
- `cursor-event`: one exported usage event; input adds uncached/read/write
  counters. `chargedCents` is the reported USD charge; nominal `totalCents` and
  request credits are not substituted. Missing token usage is unknown.
- `normalized`: `inputTokens`, `outputTokens`, `totalTokens`,
  `cachedInputTokens`, `cacheWriteInputTokens`, `reasoningOutputTokens`.
  Cache/reasoning are included in primary totals; fields may be null.

Optional `costUsd` must come from a reported charge. Cost coverage is returned as
costed/captured requests. A partial sum is not a full bill. Monetary comparisons
still require matching complete billing receipts, never prices inferred from tokens.

Optional `events[].credits` records credits actually charged for that request.
Supply a nonnegative numeric `amount` and a stable `unit` identifying the credit
system and plan (1–64 letters, digits, dots, underscores or hyphens). Omit
the field when unavailable. Never substitute a remaining account balance,
quota percentage or token-to-credit conversion. The normalized export retains
each reported amount and `creditCoverage`. A complete interval also exposes
`agentCredits` when every request has credits in the same unit from one provider.

Run `jev-dev efficiency compare --manifest comparison.json --json` or call
`jev_compare_usage` with `manifestPath`. The [comparison workflow](MEASURED-USAGE.md)
describes the required validation receipts and optional Jev ledger.
`agentCreditDelta.amount` is baseline minus treatment for matching, fully covered
agent credits only. A negative result means higher usage with Jev. A missing or
incompatible source leaves the difference null. Native Codex token snapshots
alone cannot establish a credit charge. The ledger tracks Jev separately.

## Hooks and extensions

The package's existing public library exports `exportAgentUsage(path, run)`,
`importAgentUsage(path)` and `normalizeAgentUsage(format, usage)`:

```ts
import { exportAgentUsage } from "jev-dev-harness";
exportAgentUsage(outputPath, {
  ...completedTaskMetadata,
  schemaVersion: 1, kind: "agent_usage", status: "completed",
  includesJevUsage: false,
  events: collectedResponses.map(response => ({
    requestId: response.requestId, provider: response.provider,
    format: "openai-responses", usage: response.usage ?? null,
  })),
});
```

The export allowlists metadata/counters, strips response text/prompts/unknown
fields, rejects duplicate requests and refuses overwrite. Python/shell hooks can
write the same contract and sanitize it using:

```sh
jev-dev efficiency import --input agent-usage.json --output sanitized-usage.json
```

Antigravity SDK total-only observations can map reported
`response.usage_metadata.total_token_count` to normalized `totalTokens`; leave
unreported fields null. VS Code text-only responses must use `usage: null` unless
the provider reports usage separately. Counting text is not actual request usage.

MCP: `jev_import_usage({inputPath, format: "agent_usage_v1"})` reads only specified
files without inference/writes. Restart installed MCP servers to expose the tool.

## Optional automatic capture through the existing proxy

Only for clients with configurable API endpoints; it does not intercept closed
services/TLS. Use a metadata JSON with the common identity/coverage fields above
(omit events, timestamps, kind/status; the proxy supplies them):

```sh
jev-dev efficiency begin --run-id task-jev-001
jev-dev proxy generic --upstream https://your-provider.example \
  --usage-metadata task-metadata.json --usage-output agent-usage.json \
  --measurement-run-id task-jev-001
```

Configure the client to use the proxy's localhost endpoint. The router's Jev calls
use this ledger; all other Jev tools must use the same measurement ID. Baselines
require `--no-routing` and `jevCallsObserved: false`. Routing-enabled captures
must declare Jev enabled. Metadata must not contain credentials.

Request model must match metadata (Gemini reads it from the models URL).
If the provider reports a different resolved model, the capture stays unknown;
use an exact model ID rather than an alias for controlled comparisons.
Stop gracefully with Ctrl+C/SIGTERM after all requests finish, then close the Jev ledger
with `efficiency finish`. A forced kill can lose in-memory observations; no
complete export is claimed. Empty captures are rejected. Capture one task at a time.

JSON/SSE responses are forwarded unchanged. Anthropic start/delta fields merge;
OpenAI/Gemini usage snapshots replace previous ones. Missing, invalid, oversized,
HTTP-error or failed response usage stays unknown. Only requests routed through
the proxy are observed; bypassed/hidden retries and external workers are outside
coverage. Multi-line SSE and unsupported protocols remain unknown. No request is
modified to force usage reporting: enable it in the client itself.

## Comparison compatibility

Use the existing [paired validation workflow](MEASURED-USAGE.md) with references:

```json
{"path": "agent-usage.json", "format": "agent_usage_v1"}
```

Missing `format` still means Codex JSONL, preserving 0.2.10 manifests.
`compareUsageRuns` is the general library function; `compareCodexRuns` remains an
alias. CLI `efficiency compare`, MCP `jev_compare_usage` and dashboard support
both sources. Codex-only comparisons retain schemaVersion 1; general comparisons
use schemaVersion 2 because primary counters and `agentTokenDelta` may be null.
Consumers must preserve unknown values. Do not sum repeated paired comparisons.

## Provider references

- [Anthropic cache accounting](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- [Gemini UsageMetadata](https://ai.google.dev/api/generate-content#UsageMetadata)
- [Antigravity SDK usage](https://www.antigravity.google/docs/sdk/lifecycle/)
- [Cursor exported usage](https://cursor.com/docs/account/teams/admin-api)
- [VS Code model API](https://code.visualstudio.com/api/extension-guides/ai/language-model)
