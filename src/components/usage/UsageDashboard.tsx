import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Clock,
  Coins,
  Cpu,
  Download,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { useIDEStore } from '../../store/useIDEStore';
import { toast } from '../../store/useToastStore';
import type { AIProviderId } from '../../types/ide';

const PROVIDER_LABELS: Record<AIProviderId, string> = {
  'claude-code': 'Claude Code (CLI)',
  'codex-cli': 'OpenAI Codex (CLI)',
  'gemini-cli': 'Gemini CLI',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
  deepseek: 'DeepSeek',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  xai: 'xAI (Grok)',
  ollama: 'Ollama Local',
  custom: 'Custom OpenAI-Compat',
};

const ALL_PROVIDER_IDS: AIProviderId[] = [
  'claude-code',
  'codex-cli',
  'gemini-cli',
  'openai',
  'anthropic',
  'gemini',
  'deepseek',
  'groq',
  'openrouter',
  'xai',
  'ollama',
  'custom',
];

export function UsageDashboard() {
  const usageRecords = useIDEStore((s) => s.usageRecords);
  const models = useIDEStore((s) => s.models);
  const monthlyBudgetUsd = useIDEStore((s) => s.monthlyBudgetUsd);
  const clearSeedUsage = useIDEStore((s) => s.clearSeedUsage);
  const setMonthlyBudget = useIDEStore((s) => s.setMonthlyBudget);

  const [sourceFilter, setSourceFilter] = useState<'all' | 'chat' | 'workflow'>('all');
  const [providerFilter, setProviderFilter] = useState<'all' | AIProviderId>('all');

  const filteredRecords = useMemo(() => {
    return usageRecords.filter((r) => {
      if (sourceFilter !== 'all' && r.source !== sourceFilter) return false;
      if (providerFilter !== 'all' && r.providerId !== providerFilter) return false;
      return true;
    });
  }, [usageRecords, sourceFilter, providerFilter]);

  const totals = useMemo(() => {
    let cost = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let latencySum = 0;
    let savedTokens = 0;
    let savedCostUsd = 0;
    let cacheHits = 0;

    for (const r of filteredRecords) {
      cost += r.costUsd;
      inputTokens += r.inputTokens;
      outputTokens += r.outputTokens;
      latencySum += r.latencyMs;
      savedTokens += r.savedTokens || 0;
      savedCostUsd += r.savedCostUsd || 0;
      if (r.cached) cacheHits += 1;
    }
    return {
      cost,
      tokens: inputTokens + outputTokens,
      inputTokens,
      outputTokens,
      savedTokens,
      savedCostUsd,
      cacheHits,
      count: filteredRecords.length,
      avgLatency: filteredRecords.length ? Math.round(latencySum / filteredRecords.length) : 0,
    };
  }, [filteredRecords]);

  const dailySeries = useMemo(() => {
    const byDay = new Map<string, { day: string; costUsd: number; tokens: number }>();
    const sorted = [...filteredRecords].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    for (const r of sorted) {
      const d = new Date(r.timestamp);
      const key = `${String(d.getDate()).padStart(2, '0')}/${String(
        d.getMonth() + 1
      ).padStart(2, '0')}`;
      const prev = byDay.get(key) || { day: key, costUsd: 0, tokens: 0 };
      byDay.set(key, {
        day: key,
        costUsd: Number((prev.costUsd + r.costUsd).toFixed(5)),
        tokens: prev.tokens + r.inputTokens + r.outputTokens,
      });
    }
    return Array.from(byDay.values());
  }, [filteredRecords]);

  const modelSeries = useMemo(() => {
    const byModel = new Map<string, { name: string; costUsd: number; tokens: number }>();
    for (const r of filteredRecords) {
      const mName = models.find((m) => m.id === r.modelId)?.name || r.modelId;
      const prev = byModel.get(r.modelId) || { name: mName, costUsd: 0, tokens: 0 };
      byModel.set(r.modelId, {
        name: mName,
        costUsd: Number((prev.costUsd + r.costUsd).toFixed(5)),
        tokens: prev.tokens + r.inputTokens + r.outputTokens,
      });
    }
    return Array.from(byModel.values()).sort((a, b) => b.costUsd - a.costUsd);
  }, [filteredRecords, models]);

  const budgetPercent = Math.min(100, (totals.cost / monthlyBudgetUsd) * 100);
  const hasSeedData = usageRecords.some((r) => r.isSeed);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(filteredRecords, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synapse-usage-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: 'Telemetria exportada',
      description: `${filteredRecords.length} registros salvos em JSON.`,
      variant: 'success',
    });
  };

  return (
    <div className="h-full overflow-y-auto bg-[#0B0E14] px-6 py-6 pb-28">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-100">
              Consumo, Tokens & Economia Real
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Telemetria em tempo real da Chatbar Central, Arena Multi-IA, Workflows e economia gerada por Cache & Auto-Router.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {hasSeedData && (
              <button
                type="button"
                onClick={() => {
                  clearSeedUsage();
                  toast({
                    title: 'Dados de demonstração removidos',
                    variant: 'info',
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-[#161C29] hover:bg-rose-500/15 border border-[#232C3F] hover:border-rose-500/40 text-xs text-slate-300 hover:text-rose-200 flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar Dados Demo</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportJson}
              className="px-3 py-1.5 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-xs text-slate-200 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Exportar JSON</span>
            </button>
          </div>
        </div>

        {/* 5 KPI Cards incl. Economia Total */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Custo Total</span>
              <Coins className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono text-emerald-300">
              ${totals.cost.toFixed(4)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Orçamento: ${monthlyBudgetUsd.toFixed(2)}/mês
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-[#111620] to-purple-500/10 border border-emerald-500/35">
            <div className="flex items-center justify-between text-xs text-emerald-300 font-medium">
              <span>Economia Total</span>
              <Sparkles className="w-4 h-4 text-amber-300" />
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono text-amber-300">
              {totals.savedTokens.toLocaleString()} tok
            </div>
            <div className="text-[11px] text-emerald-300/90 mt-1 font-mono">
              ${totals.savedCostUsd.toFixed(4)} poupados ({totals.cacheHits} hits)
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Tokens Totais</span>
              <Cpu className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono text-slate-100">
              {totals.tokens.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 font-mono">
              {totals.inputTokens.toLocaleString()} in · {totals.outputTokens.toLocaleString()} out
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Requisições</span>
              <Activity className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono text-slate-100">
              {totals.count}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Chatbar + Arena + Workflows
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F] col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Latência Média</span>
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono text-slate-100">
              {totals.avgLatency}ms
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Inclui hits instantâneos (~4ms)
            </div>
          </div>
        </div>

        {/* Monthly Budget Bar */}
        <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F] space-y-2.5">
          <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
            <span className="font-medium text-slate-200">
              Limite de Orçamento Mensal ({budgetPercent.toFixed(1)}% utilizado)
            </span>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Meta USD:</span>
              <input
                type="number"
                min={1}
                step={5}
                value={monthlyBudgetUsd}
                onChange={(e) => setMonthlyBudget(Number(e.target.value) || 25)}
                className="w-20 px-2 py-1 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs font-mono text-slate-100 focus:outline-none"
              />
            </div>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#0B0E14] overflow-hidden border border-[#232C3F]">
            <div
              className={`h-full transition-all ${
                budgetPercent > 85
                  ? 'bg-rose-500'
                  : budgetPercent > 60
                  ? 'bg-amber-400'
                  : 'bg-gradient-to-r from-indigo-500 to-cyan-400'
              }`}
              style={{ width: `${Math.max(2, budgetPercent)}%` }}
            />
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F]">
            <h2 className="text-sm font-semibold text-slate-100 mb-3">
              Custo Diário (USD)
            </h2>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailySeries}>
                  <defs>
                    <linearGradient id="costGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#22D3EE" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232C3F" />
                  <XAxis dataKey="day" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111620',
                      borderColor: '#2B364D',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="costUsd"
                    name="Custo ($)"
                    stroke="#22D3EE"
                    fillOpacity={1}
                    fill="url(#costGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F]">
            <h2 className="text-sm font-semibold text-slate-100 mb-3">
              Tokens por Modelo
            </h2>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={modelSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232C3F" />
                  <XAxis dataKey="name" stroke="#64748B" fontSize={10} />
                  <YAxis stroke="#64748B" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111620',
                      borderColor: '#2B364D',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="tokens"
                    name="Tokens"
                    fill="#6366F1"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* History Table */}
        <div className="rounded-2xl bg-[#111620] border border-[#232C3F] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232C3F] flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Histórico de Consumo ({filteredRecords.length})
            </h2>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={sourceFilter}
                onChange={(e) =>
                  setSourceFilter(e.target.value as 'all' | 'chat' | 'workflow')
                }
                className="px-2.5 py-1 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-200 focus:outline-none"
              >
                <option value="all">Todas Origens</option>
                <option value="chat">Chatbar Central</option>
                <option value="workflow">Workflows</option>
              </select>

              <select
                value={providerFilter}
                onChange={(e) =>
                  setProviderFilter(e.target.value as 'all' | AIProviderId)
                }
                className="px-2.5 py-1 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-200 focus:outline-none"
              >
                <option value="all">Todos Provedores</option>
                {ALL_PROVIDER_IDS.map((pid) => (
                  <option key={pid} value={pid}>
                    {PROVIDER_LABELS[pid]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0D1119] text-[10px] uppercase tracking-wider text-slate-400 border-b border-[#232C3F] sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Data/Hora</th>
                  <th className="px-4 py-2.5">Modelo</th>
                  <th className="px-4 py-2.5">Origem</th>
                  <th className="px-4 py-2.5">Tokens (In/Out)</th>
                  <th className="px-4 py-2.5">Latência</th>
                  <th className="px-4 py-2.5">Modo / Cache</th>
                  <th className="px-4 py-2.5 text-right">Custo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232C3F]/70">
                {filteredRecords.map((r) => {
                  const mName = models.find((m) => m.id === r.modelId)?.name || r.modelId;
                  return (
                    <tr key={r.id} className="hover:bg-[#161C29]/60">
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">
                        {new Date(r.timestamp).toLocaleString('pt-BR')}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-100">{mName}</td>
                      <td className="px-4 py-2.5 text-slate-300">{r.sourceLabel}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">
                        <div>
                          {r.inputTokens.toLocaleString()} / {r.outputTokens.toLocaleString()}
                        </div>
                        {r.savedTokens && r.savedTokens > 0 && (
                          <div className="text-[10px] text-amber-300">
                            ⚡ {r.savedTokens.toLocaleString()} poupados
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-400">
                        {r.latencyMs}ms
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              r.mode === 'live'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {r.mode}
                          </span>
                          {r.cached && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                              <Zap className="w-2.5 h-2.5" />
                              CACHE HIT
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-emerald-300">
                        <div>${r.costUsd.toFixed(5)}</div>
                        {r.savedCostUsd && r.savedCostUsd > 0 && (
                          <div className="text-[10px] text-amber-300">
                            -${r.savedCostUsd.toFixed(5)}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
