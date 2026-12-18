import type { TelemetryMetrics } from "./telemetry.js";
import type { AgentSample } from "./agent-collection.js";

export const FACTUAL_EFFICIENCY_INSTRUCTION = [
  "Apresente um bloco '### ⚡ Eficiência Jev' conciso e pertinente à tarefa, usando somente resultados observados.",
  "Para ranking concluído, informe entradas, candidatos filtrados e avaliados, arquivos selecionados, uso reportado e latência. Entradas não são necessariamente arquivos.",
  "Se scanPartial for true, informe que a varredura foi parcial e complemente a busca quando necessário.",
  "Se a chamada falhar ou expirar, informe o ocorrido sem inventar contagens ou causa. Indique fallback e motivo quando retornados.",
  "Informe tokens e custos das respostas validadas com cobertura. Identifique priceEstimate como estimativa de tabela e cacheReuse como entrada histórica, separados do custo reportado.",
  "Separe agentUsage do uso do Jev. Indique turno parcial se complete for false. standardCredits é uma estimativa pela tarifa Standard. Só credits representa créditos informados.",
  "Mostre entrada, parcela em cache, saída, total e créditos disponíveis. contextEstimate indica apenas o volume potencial dos trechos omitidos caso todos fossem lidos. Não o some à economia medida.",
  "Economia da tarefa permanece não medida sem comparação válida com baseline. Com manifesto disponível, use jev_compare_usage e separe os saldos do agente, do conjunto com Jev, dos créditos e dos recibos.",
  "Cache e heurística não são chamadas novas ao modelo. Só afirme verificação de comandos, auditoria de diff ou lint quando executada, com escopo e resultado.",
].join(" ");

/** Normalize IEEE-754 decimal drift in reported amounts and differences. */
export function roundUsageAmount(value: number): number {
  if (!Number.isFinite(value)) return value;
  const rounded = Math.abs(value) < 1e12 ? Number(value.toFixed(10)) : value;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export const roundUsd = roundUsageAmount;

// Public input rates from https://docs.typesafe.ai/models (output is free).
// Only recognize the provider's own endpoints and the resolved model, never a proxy or alias.
export function estimateJevPrice(provider: string, baseURL: string, model: string, input: number | null, at: number) {
  if (input === null || !Number.isSafeInteger(input) || input < 0 || !Number.isFinite(at)) return undefined;
  const endpoint = baseURL.replace(/\/$/, "");
  const us = endpoint === "https://api.us.typesafe.ai";
  if (provider !== "typesafe" || (!us && endpoint !== "https://api.typesafe.ai")
      || !/^jev-1\.(13|14|16)\.0$/.test(model)) return undefined;
  const launch = model === "jev-1.16.0" && at >= Date.UTC(2026, 11, 16) && at < Date.UTC(2027, 0, 1);
  const standard = input * 0.042 * (us ? 1.1 : 1) / 1_000_000;
  return { costUsd: roundUsd(launch ? standard / 2 : standard), discountUsd: launch ? roundUsd(standard / 2) : 0 };
}

/** Usage covers validated responses, not unreported retries or failed requests. */
export function buildModelUsageReport(metrics: TelemetryMetrics) {
  const newModelCalls = metrics.newModelCalls ?? null;
  const costedRequests = metrics.costedRequests ?? 0;
  const reportedCostUsd = costedRequests > 0 && metrics.reportedCostUsd !== undefined ? roundUsd(metrics.reportedCostUsd) : null;
  return {
    newModelCalls,
    validatedResponses: metrics.validatedResponses ?? null,
    provider: metrics.provider ?? null,
    decisionModels: metrics.decisionModels ?? [],
    newTokens: { input: metrics.tokensSent, output: metrics.tokensReceived },
    tokenCoverage: { inputTokenRequests: metrics.inputTokenRequests ?? null,
      outputTokenRequests: metrics.outputTokenRequests ?? null, validatedResponses: metrics.validatedResponses ?? null },
    reportedCostUsd,
    costCoverage: { costedRequests, newModelCalls, scope: "validated_responses_only; excludes unreported retries and failures" },
    priceEstimate: metrics.estimatedRequests ? {
      costUsd: metrics.estimatedCostUsd,
      discountVsStandardUsd: metrics.estimatedDiscountUsd,
      requests: metrics.estimatedRequests,
      source: "https://docs.typesafe.ai/models",
      scope: "public_input_rates_only_for_responses_without_reported_cost",
    } : null,
  };
}

/** Compare distinct redacted Stage B snippets, without retaining text or assuming a host read. */
export function estimateContext(candidates: { relativePath: string; snippet?: string }[], selected: { path: string }[]) {
  const paths = new Set(selected.map(item => item.path));
  const snippets = new Set<string>();
  const retained = new Set<string>();
  for (const { relativePath, snippet } of candidates) {
    if (!snippet?.trim()) continue;
    snippets.add(snippet);
    if (paths.has(relativePath)) retained.add(snippet);
  }
  if (!snippets.size) return undefined;
  let omittedCharacters = 0;
  for (const snippet of snippets) {
    if (!retained.has(snippet)) omittedCharacters += Array.from(snippet).length;
  }
  const charactersPerToken = 4;
  return {
    candidateSnippets: snippets.size, omittedSnippets: snippets.size - retained.size,
    omittedCharacters, charactersPerToken, potentialTokens: Math.ceil(omittedCharacters / charactersPerToken),
  };
}

export function buildContextEfficiencyReport(metrics: TelemetryMetrics, sample?: AgentSample) {
  const usage = buildModelUsageReport(metrics);
  const estimate = metrics.contextEstimate;
  const agentUsage = sample && { source: sample.source, provider: sample.provider, complete: sample.complete,
    usage: sample.usage, costUsd: sample.costUsd, credits: sample.credits, standardCredits: sample.standardCredits };
  const { newModelCalls, reportedCostUsd, priceEstimate, costCoverage: { costedRequests } } = usage;
  const summaryMessage = [
    "### ⚡ Eficiência Jev",
    `- Contexto: ${metrics.initialCandidates} entradas visitadas (sem conteúdo de diretórios ignorados); ${metrics.filteredCandidates} após filtros; ${metrics.evaluatedCandidates ?? "não informado"} candidatos avaliados; ${metrics.selectedCount} arquivos selecionados.`,
    ...(metrics.scanPartial ? [`- Varredura parcial: limite de ${metrics.scanBudgetMs} ms atingido após ${metrics.scanElapsedMs} ms; arquivos relevantes podem não ter sido visitados.`] : []),
    `- Modelo: ${metrics.provider ?? "não informado"}; ${(metrics.decisionModels ?? []).join(", ") || "não informado"}; cache ${metrics.cacheHits} hits / ${metrics.cacheMisses} misses; ${newModelCalls === 0 ? "nenhuma chamada nova ao modelo" : `${newModelCalls ?? "não informado"} chamadas novas ao modelo`}.`,
    `- Uso reportado nas respostas validadas: ${metrics.tokensSent ?? "não informado"}/${metrics.tokensReceived ?? "não informado"} tokens de entrada/saída (cobertura ${metrics.inputTokenRequests ?? "?"}/${metrics.outputTokenRequests ?? "?"} de ${metrics.validatedResponses ?? "?"} respostas); custo ${reportedCostUsd === null ? "não informado" : `US$ ${reportedCostUsd}`} (${costedRequests}/${newModelCalls ?? "?"} chamadas com custo informado). Retries e falhas sem uso reportado não estão incluídos.`,
    `- Execução: ${metrics.latencyMs} ms; fallback: ${metrics.fallbackUsed ? "sim" : "não"}${metrics.fallbackReason ? ` (${metrics.fallbackReason})` : ""}; erros: ${metrics.errors}. Este ranking não audita comandos ou diffs.`,
    ...(priceEstimate ? [`- Preço de tabela estimado em US$ ${priceEstimate.costUsd} para ${priceEstimate.requests} chamadas sem cobrança informada. Desconto estimado de US$ ${priceEstimate.discountVsStandardUsd} sobre a tarifa padrão.`] : []),
    ...(metrics.cachedInputRequests ? [`- As decisões reutilizadas tinham ${metrics.cachedInputTokens} tokens de entrada nas chamadas originais (${metrics.cachedInputRequests}/${metrics.cacheHits} acertos com registro). Esses tokens ficam fora do consumo novo.`] : []),
    ...(agentUsage ? [`- Agente (${agentUsage.complete ? "turno concluído" : "turno parcial"}) consumiu ${agentUsage.usage.totalTokens ?? "quantidade desconhecida de"} tokens. `
      + `Entrada ${agentUsage.usage.inputTokens ?? "?"} (em cache ${agentUsage.usage.cachedInputTokens ?? "?"}), saída ${agentUsage.usage.outputTokens ?? "?"}. `
      + (agentUsage.costUsd == null ? "" : `Custo informado de US$ ${agentUsage.costUsd}. `)
      + (agentUsage.credits ? `Créditos informados em ${agentUsage.credits.unit} somam ${agentUsage.credits.amount}.` : "Débito em créditos não informado.")
      + (agentUsage.standardCredits === null ? "" : ` Estimativa pela tarifa Standard de ${agentUsage.standardCredits} créditos.`)] : []),
    ...(estimate ? [`- Contexto potencialmente evitado se todos os trechos fossem lidos, cerca de ${estimate.potentialTokens} tokens em ${estimate.omittedSnippets} de ${estimate.candidateSnippets} trechos distintos (${estimate.charactersPerToken} caracteres por token).`] : []),
    "- Economia da tarefa não medida. Use jev_compare_usage com execuções equivalentes sem e com Jev.",
  ].join("\n");
  return {
    schemaVersion: 2,
    entriesFound: metrics.initialCandidates,
    candidatesAfterFilters: metrics.filteredCandidates,
    candidatesEvaluated: metrics.evaluatedCandidates ?? null,
    selectedFiles: metrics.selectedCount,
    contextEstimate: estimate ?? null,
    agentUsage,
    scanPartial: metrics.scanPartial ?? null,
    scanBudgetMs: metrics.scanBudgetMs ?? null,
    scanElapsedMs: metrics.scanElapsedMs ?? null,
    cachedDecisions: metrics.cacheHits,
    ...usage,
    cacheReuse: { originalInputTokens: metrics.cachedInputTokens ?? null, hitsWithInput: metrics.cachedInputRequests ?? 0 },
    cacheHits: metrics.cacheHits,
    cacheMisses: metrics.cacheMisses,
    latencyMs: metrics.latencyMs,
    fallbackUsed: metrics.fallbackUsed,
    fallbackReason: metrics.fallbackReason,
    tokenSavings: null,
    moneySavings: null,
    savingsStatus: "not_measured",
    commandAudit: "not_executed",
    diffAudit: "not_executed",
    instructionForAgent: FACTUAL_EFFICIENCY_INSTRUCTION,
    summaryMessage,
  };
}
