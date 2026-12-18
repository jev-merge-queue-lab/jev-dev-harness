import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import vm from "node:vm";

// Exercise the actual inline dashboard code without introducing a DOM dependency.
function dashboard(storage = new Map<string, string>()) {
  const elements = new Map<string, any>();
  const document = { createElement(tag: string) {
    return { tag, textContent: "", children: [] as any[], append(...children: any[]) { this.children.push(...children); } };
  }, getElementById(id: string) {
    if (!elements.has(id)) {
      const hidden = new Set(["hidden"]);
      elements.set(id, { textContent: "", href: "", hidden,
        replaceChildren(...nodes: any[]) { this.children = nodes; },
        classList: { add: (c: string) => hidden.add(c), toggle: (c: string, on: boolean) => on ? hidden.add(c) : hidden.delete(c) },
        addEventListener(_event: string, fn: () => void) { this.click = fn; }, click() {},
        set innerHTML(_html: string) { throw new Error("Untrusted markup rendered"); } });
    }
    return elements.get(id);
  } };
  const context = vm.createContext({ document, localStorage: { getItem: (k: string) => storage.get(k), setItem: (k: string, v: string) => storage.set(k, v) }, fetch: vi.fn() });
  const html = fs.readFileSync(new URL("../../dashboard/index.html", import.meta.url), "utf8");
  const start = html.indexOf("    let updateNoticeKey");
  const end = html.indexOf("    // Init & Language Auto-detection", start);
  if (start < 0 || end < 0) throw new Error("Dashboard update script missing");
  vm.runInContext(html.slice(start, end), context);
  vm.runInContext(html.slice(html.indexOf("    function renderPlatformUsage("), html.indexOf("    function updateTelemetryUi(")), context);
  return { context, elements, storage, run: (code: string) => vm.runInContext(code, context) };
}
describe("Dashboard efficiency", () => {
  it("labels Standard estimates, partial turns and true zeroes without using untrusted markup", () => {
    const ui = dashboard();
    ui.context.usage = { eventWindow: 2, rows: [
      { platform: "<b>Codex</b>", source: "codex", provider: "openai", records: 1,
        tokens: 120, tokenRecords: 1, partialRecords: 1, standardCredits: 0.05, standardRecords: 1,
        inputTokens: 100, inputRecords: 1, cachedInputTokens: 80, cachedRecords: 1, outputTokens: 20, outputRecords: 1,
        lastCollectedAt: "2026-12-18T17:00:00Z" },
      { platform: "Trae", source: "proxy", provider: "test", records: 1, credits: 0, creditRecords: 1, creditUnit: "plan" },
    ] };
    ui.run("renderPlatformUsage(usage, 'en')");
    const rows = ui.elements.get("platformRows").children;
    expect(rows[0].children[0].textContent).toBe("<b>Codex</b>");
    expect(rows[0].children[4].textContent).toContain("0.05 · estimate Standard");
    expect(rows[0].children[6].textContent).toContain("partial");
    expect(rows[0].children[7].textContent).toBe("100 (1/1) / 80 (1/1) / 20 (1/1)");
    expect(rows[0].children[8].textContent).toContain("2026");
    expect(rows[1].children[3].textContent).toBe("—");
    expect(rows[1].children[4].textContent).toBe("0 plan (1/1)");
    ui.run("renderPlatformUsage(null, 'pt')");
    expect(ui.elements.get("platformUsage").hidden).toBe(true);
  });
  it("shows the latest signed differences, distinguishes scope and clears stale numbers", () => {
    const ui = dashboard();
    const value = (id: string) => ui.elements.get(id).textContent;
    ui.context.pair = { taskId: "<b>example</b>", agentTokenDelta: 100, pipelineTokenDelta: -40, moneyDeltaUsd: 0,
      agentCreditDelta: { amount: -2, unit: "plan" } };
    ui.run("renderEfficiency({ latestComparison: pair }, 'pt')");
    expect(value("metricTokensSaved")).toBe("-40");
    expect(value("metricTokensSavedSub")).toContain("Agente e Jev · <b>example</b>");
    expect(value("metricTokensSavedSub")).toContain("Créditos do agente -2 plan");
    expect(value("metricDollarsSaved")).toBe("US$ 0");
    ui.run("renderEfficiency({ latestComparison: { agentTokenDelta: 0, taskId: 'task' } }, 'en')");
    expect(value("metricTokensSaved")).toBe("0");
    expect(value("metricTokensSavedSub")).toContain("Agent only");
    expect(value("metricDollarsSaved")).toBe("Not measured");
    ui.run("renderEfficiency({ usage: { eventsWithUsage: 1, eventsWithoutUsage: 0, inputTokens: 100, outputTokens: 20, costedRequests: 0, newModelCalls: 1, estimatedRequests: 1, estimatedCostUsd: 0.0000021, estimatedDiscountUsd: 0.0000021 } }, 'en')");
    expect(value("metricTokensSaved")).toBe("Not measured");
    expect(value("measuredUsage")).toContain("Estimated list price of US$ 0.0000021 (1/1)");
    ui.run("renderEfficiency({ usage: { eventsWithUsage: 1, eventsWithoutUsage: 0 }, latestContextEstimate: { platform: 'Codex', omittedSnippets: 2, potentialTokens: 99 } }, 'pt')");
    expect(value("measuredUsage")).toContain("99 tokens se fossem lidos");
    expect(value("metricTokensSaved")).toBe("Não medida");
    expect(value("metricTokensSavedSub")).not.toContain("plan");
    ui.run("renderEfficiency({}, 'en')");
    expect(value("metricDollarsSaved")).toBe("Not measured");
  });
});
describe("Dashboard update notice", () => {
  it("renders shared text safely, persists dismissal and shows a different release", () => {
    const ui = dashboard();
    const info = { currentVersion: "0.2.12", latestVersion: "0.2.13", status: "update_available",
      notice: "Why: <img onerror=alert(1)>\nRequirements: Node.js >=22\nRestart required", releaseUrl: "https://github.com/celolopes/jev-dev-harness/releases/tag/v0.2.13" };
    ui.context.info = info; ui.run("renderUpdate(info)");
    expect(ui.elements.get("updateNotice").textContent).toBe(info.notice);
    expect(ui.elements.get("updateBanner").hidden.has("hidden")).toBe(false);
    ui.elements.get("dismissUpdate").click(); ui.run("renderUpdate(info)");
    expect(ui.elements.get("updateBanner").hidden.has("hidden")).toBe(true);
    const reload = dashboard(ui.storage); reload.context.info = info; reload.run("renderUpdate(info)");
    expect(reload.elements.get("updateBanner").hidden.has("hidden")).toBe(true);
    reload.context.info = { ...info, latestVersion: "0.2.14" }; reload.run("renderUpdate(info)");
    expect(reload.elements.get("updateBanner").hidden.has("hidden")).toBe(false);
  });
  it("shows unavailable on HTTP/network failure and hides the notice when current", async () => {
    const ui = dashboard();
    ui.context.fetch.mockResolvedValueOnce({ ok: false });
    await ui.run("checkUpdates()");
    expect(ui.elements.get("updateNotice").textContent).toContain("status is unknown");
    expect(ui.elements.get("updateRelease").hidden.has("hidden")).toBe(true);
    ui.context.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ currentVersion: "0.2.13", latestVersion: "0.2.13", status: "up_to_date", notice: null }) });
    await ui.run("checkUpdates()");
    expect(ui.elements.get("updateBanner").hidden.has("hidden")).toBe(true);
  });
});
