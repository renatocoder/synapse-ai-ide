import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Brain,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  Radar,
  RefreshCw,
  Server,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { useIDEStore } from '../../store/useIDEStore';
import { toast } from '../../store/useToastStore';
import type { AIProviderId } from '../../types/ide';

const LOCAL_CLI_PROVIDERS = new Set<AIProviderId>([
  'claude-code',
  'codex-cli',
  'gemini-cli',
]);

const PROVIDER_FILTER_TABS: Array<{ id: 'all' | AIProviderId; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'codex-cli', label: 'Codex CLI' },
  { id: 'gemini-cli', label: 'Gemini CLI' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'groq', label: 'Groq' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'xai', label: 'xAI' },
  { id: 'ollama', label: 'Ollama' },
  { id: 'custom', label: 'Custom' },
];

export function ModelsView() {
  const providers = useIDEStore((s) => s.providers);
  const models = useIDEStore((s) => s.models);
  const selectedModelId = useIDEStore((s) => s.selectedModelId);
  const usageRecords = useIDEStore((s) => s.usageRecords);
  const claudeStatus = useIDEStore((s) => s.claudeStatus);
  const bridgeReport = useIDEStore((s) => s.bridgeReport);

  const updateProvider = useIDEStore((s) => s.updateProvider);
  const testProvider = useIDEStore((s) => s.testProvider);
  const toggleModelEnabled = useIDEStore((s) => s.toggleModelEnabled);
  const selectModel = useIDEStore((s) => s.selectModel);
  const detectAllBridges = useIDEStore((s) => s.detectAllBridges);
  const syncBrainAllAIs = useIDEStore((s) => s.syncBrainAllAIs);
  const setClaudeModalOpen = useIDEStore((s) => s.setClaudeModalOpen);

  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [testingId, setTestingId] = useState<AIProviderId | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [filterProvider, setFilterProvider] = useState<'all' | AIProviderId>('all');

  const statsByModel = useMemo(() => {
    const map = new Map<string, { count: number; cost: number; tokens: number }>();
    for (const r of usageRecords) {
      const prev = map.get(r.modelId) || { count: 0, cost: 0, tokens: 0 };
      map.set(r.modelId, {
        count: prev.count + 1,
        cost: prev.cost + r.costUsd,
        tokens: prev.tokens + r.inputTokens + r.outputTokens,
      });
    }
    return map;
  }, [usageRecords]);

  const handleTest = async (id: AIProviderId) => {
    setTestingId(id);
    await testProvider(id);
    setTestingId(null);
    const updated = useIDEStore.getState().providers.find((p) => p.id === id);
    if (updated) {
      toast({
        title: `${updated.name}: ${
          updated.status === 'connected' ? 'Conectado' : 'Falha na conexão'
        }`,
        description: updated.statusMessage,
        variant: updated.status === 'connected' ? 'success' : 'warning',
      });
    }
  };

  const handleDetectBridges = async () => {
    setDetecting(true);
    const report = await detectAllBridges();
    setDetecting(false);

    const found: string[] = [];
    if (report.claude.available) {
      found.push(`Claude Code ${report.claude.version ? `v${report.claude.version}` : ''}`.trim());
    }
    if (report.codex.available) {
      found.push(`Codex CLI ${report.codex.version ? `v${report.codex.version}` : ''}`.trim());
    }
    if (report.geminiCli.available) {
      found.push(
        `Gemini CLI ${report.geminiCli.version ? `v${report.geminiCli.version}` : ''}`.trim()
      );
    }
    if (report.ollama.available) {
      found.push(`Ollama (${report.ollama.models.length} modelos)`);
    }

    toast({
      title: found.length
        ? `${found.length} ponte(s) local(is) detectada(s)`
        : 'Nenhuma CLI local detectada neste modo',
      description: found.length
        ? found.join(' · ')
        : 'Execute no Desktop App Electron (npm run dev) para detectar CLIs locais.',
      variant: found.length ? 'success' : 'info',
    });
  };

  const handleSyncAllAIs = async () => {
    setSyncingAll(true);
    await syncBrainAllAIs();
    setSyncingAll(false);
  };

  const filteredModels =
    filterProvider === 'all'
      ? models
      : models.filter((m) => m.providerId === filterProvider);

  return (
    <div className="h-full overflow-y-auto bg-[#0B0E14] px-6 py-6 pb-28">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header + Universal Bridge Actions */}
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-100">
              Ponte Universal de IAs & Provedores ({providers.length})
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Conecte CLIs locais (Claude Code, OpenAI Codex, Gemini CLI, Ollama), APIs Cloud (OpenAI, Anthropic, Gemini, DeepSeek, Groq, OpenRouter, xAI) ou qualquer endpoint OpenAI-Compatível.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={detecting}
              onClick={() => void handleDetectBridges()}
              className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/45 text-xs font-medium text-cyan-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {detecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Radar className="w-3.5 h-3.5" />
              )}
              <span>Detectar CLIs Locais</span>
            </button>

            <button
              type="button"
              disabled={syncingAll}
              onClick={() => void handleSyncAllAIs()}
              className="px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/45 text-xs font-medium text-purple-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {syncingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Sincronizar Cérebro p/ CLAUDE.md + AGENTS.md + GEMINI.md</span>
            </button>
          </div>
        </div>

        {/* Detected Local Bridges Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              label: 'Claude Code CLI',
              available: bridgeReport?.claude.available ?? claudeStatus.available,
              detail:
                bridgeReport?.claude.available || claudeStatus.available
                  ? `v${bridgeReport?.claude.version || claudeStatus.version || 'local'} · ${
                      bridgeReport?.claude.sessionsCount ?? claudeStatus.sessions.length
                    } sessões`
                  : 'Não detectado',
            },
            {
              label: 'OpenAI Codex CLI',
              available: Boolean(bridgeReport?.codex.available),
              detail: bridgeReport?.codex.available
                ? `v${bridgeReport.codex.version || 'local'} pronto`
                : 'Não detectado',
            },
            {
              label: 'Gemini CLI',
              available: Boolean(bridgeReport?.geminiCli.available),
              detail: bridgeReport?.geminiCli.available
                ? `v${bridgeReport.geminiCli.version || 'local'} pronto`
                : 'Não detectado',
            },
            {
              label: 'Ollama Local',
              available: Boolean(bridgeReport?.ollama.available),
              detail: bridgeReport?.ollama.available
                ? `${bridgeReport.ollama.models.length} modelo(s) instalado(s)`
                : 'Offline / porta 11434',
            },
          ].map((item) => (
            <div
              key={item.label}
              className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                item.available
                  ? 'bg-emerald-500/5 border-emerald-500/35'
                  : 'bg-[#111620] border-[#232C3F]'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      item.available ? 'bg-emerald-400' : 'bg-slate-600'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </div>
                <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                  {item.detail}
                </div>
              </div>
              <Terminal
                className={`w-4 h-4 shrink-0 ${
                  item.available ? 'text-emerald-400' : 'text-slate-600'
                }`}
              />
            </div>
          ))}
        </div>

        {/* Provider Cards (All 12 Universal Bridge Providers) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {providers.map((provider) => {
            const revealed = Boolean(revealedKeys[provider.id]);
            const isTesting = testingId === provider.id;
            const isCli = LOCAL_CLI_PROVIDERS.has(provider.id);
            const isClaude = provider.id === 'claude-code';
            const isOllama = provider.id === 'ollama';
            const isCustom = provider.id === 'custom';

            return (
              <div
                key={provider.id}
                className={`p-4 rounded-2xl bg-[#111620] border space-y-3 ${
                  isClaude
                    ? 'border-amber-500/35 shadow-sm shadow-amber-500/5'
                    : provider.status === 'connected'
                    ? 'border-emerald-500/30'
                    : 'border-[#232C3F]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                        isClaude
                          ? 'bg-amber-500/15 border-amber-500/35'
                          : isCli
                          ? 'bg-cyan-500/15 border-cyan-500/35'
                          : isOllama || isCustom
                          ? 'bg-purple-500/15 border-purple-500/35'
                          : 'bg-indigo-500/15 border-indigo-500/30'
                      }`}
                    >
                      {isCli ? (
                        <Terminal
                          className={`w-4 h-4 ${
                            isClaude ? 'text-amber-300' : 'text-cyan-300'
                          }`}
                        />
                      ) : isOllama || isCustom ? (
                        <Server className="w-4 h-4 text-purple-300" />
                      ) : (
                        <Bot className="w-4 h-4 text-indigo-300" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-100 truncate">
                        {provider.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 uppercase">
                        {provider.id}
                        {isCli ? ' · CLI LOCAL ($0 API)' : isOllama ? ' · LOCALHOST' : ''}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                      provider.status === 'connected'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : provider.status === 'error'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {provider.status === 'connected' ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : provider.status === 'error' ? (
                      <AlertCircle className="w-3 h-3" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    {provider.status === 'connected'
                      ? 'Conectado'
                      : provider.status === 'error'
                      ? 'Erro'
                      : 'Modo Demo'}
                  </span>
                </div>

                {/* Provider-specific Body */}
                {isClaude ? (
                  <div className="space-y-2">
                    <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-[11px] font-mono space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Binário:</span>
                        <span className="text-cyan-300 truncate">
                          {claudeStatus.binaryPath || 'Não detectado (requer Electron)'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Sessões locais:</span>
                        <span className="text-emerald-300">
                          {claudeStatus.sessions.length} sessão(ões)
                          {claudeStatus.version ? ` · v${claudeStatus.version}` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => void handleTest(provider.id)}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#2B364D] text-xs text-slate-200 flex items-center justify-center gap-1.5"
                      >
                        {isTesting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                        ) : (
                          <PlugZap className="w-3.5 h-3.5 text-cyan-400" />
                        )}
                        <span>Testar Conexão</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setClaudeModalOpen(true)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-1.5"
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        <span>Sessões</span>
                      </button>
                    </div>
                  </div>
                ) : isCli ? (
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#0B0E14] border border-[#232C3F]">
                    <div className="min-w-0 text-[11px] font-mono text-slate-300 truncate">
                      {provider.id === 'codex-cli'
                        ? bridgeReport?.codex.available
                          ? `codex.exe v${bridgeReport.codex.version || 'local'}`
                          : 'codex.exe (PATH / LocalAppData)'
                        : bridgeReport?.geminiCli.available
                        ? `gemini v${bridgeReport.geminiCli.version || 'local'}`
                        : 'gemini CLI (PATH)'}
                    </div>
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={() => void handleTest(provider.id)}
                      className="px-3 py-1 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#2B364D] text-xs text-slate-200 flex items-center gap-1.5 shrink-0"
                    >
                      {isTesting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                      ) : (
                        <PlugZap className="w-3.5 h-3.5 text-cyan-400" />
                      )}
                      <span>Testar</span>
                    </button>
                  </div>
                ) : isOllama ? (
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Endpoint Local
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          value={provider.baseUrl}
                          onChange={(e) =>
                            updateProvider(provider.id, { baseUrl: e.target.value })
                          }
                          className="flex-1 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          disabled={isTesting}
                          onClick={() => void handleTest(provider.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#2B364D] text-xs text-slate-200 flex items-center gap-1.5 shrink-0"
                        >
                          {isTesting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                          ) : (
                            <PlugZap className="w-3.5 h-3.5 text-cyan-400" />
                          )}
                          <span>Testar</span>
                        </button>
                      </div>
                    </div>
                    {bridgeReport?.ollama.models && bridgeReport.ollama.models.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-[10px] text-slate-500 mr-1">Detectados:</span>
                        {bridgeReport.ollama.models.slice(0, 6).map((mName) => (
                          <span
                            key={mName}
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                          >
                            {mName}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : isCustom ? (
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Base URL OpenAI-Compatível (LM Studio, vLLM, Together, Perplexity)
                      </label>
                      <input
                        value={provider.baseUrl}
                        onChange={(e) =>
                          updateProvider(provider.id, { baseUrl: e.target.value })
                        }
                        placeholder="http://localhost:1234"
                        className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type={revealed ? 'text' : 'password'}
                        value={provider.apiKey}
                        onChange={(e) =>
                          updateProvider(provider.id, { apiKey: e.target.value })
                        }
                        placeholder="API Key (opcional p/ servidor local)..."
                        className="flex-1 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs font-mono text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => void handleTest(provider.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#2B364D] text-xs text-slate-200 flex items-center gap-1.5 shrink-0"
                      >
                        {isTesting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                        ) : (
                          <PlugZap className="w-3.5 h-3.5 text-cyan-400" />
                        )}
                        <span>Testar</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      API Key ({provider.baseUrl})
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={revealed ? 'text' : 'password'}
                          value={provider.apiKey}
                          onChange={(e) =>
                            updateProvider(provider.id, { apiKey: e.target.value })
                          }
                          placeholder={`Cole sua chave ${provider.name}...`}
                          className="w-full pl-3 pr-9 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs font-mono text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedKeys((prev) => ({
                              ...prev,
                              [provider.id]: !prev[provider.id],
                            }))
                          }
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                        >
                          {revealed ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => void handleTest(provider.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#2B364D] text-xs text-slate-200 flex items-center gap-1.5 shrink-0"
                      >
                        {isTesting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                        ) : (
                          <PlugZap className="w-3.5 h-3.5 text-cyan-400" />
                        )}
                        <span>Testar</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                  <span className="truncate">{provider.statusMessage}</span>
                  {provider.lastLatencyMs !== undefined && (
                    <span className="font-mono text-cyan-300 shrink-0 ml-2">
                      {provider.lastLatencyMs}ms
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Model Catalog Table */}
        <div className="rounded-2xl bg-[#111620] border border-[#232C3F] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232C3F] flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-400" />
              Catálogo Universal de Modelos ({filteredModels.length})
            </h2>
            <div className="flex items-center gap-1 flex-wrap">
              {PROVIDER_FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterProvider(tab.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-medium transition-colors ${
                    filterProvider === tab.id
                      ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-[#161C29]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0D1119] text-[10px] uppercase tracking-wider text-slate-400 border-b border-[#232C3F]">
                <tr>
                  <th className="px-4 py-2.5">Modelo</th>
                  <th className="px-4 py-2.5">Contexto</th>
                  <th className="px-4 py-2.5">Preço (In / Out 1M)</th>
                  <th className="px-4 py-2.5">Uso Registrado</th>
                  <th className="px-4 py-2.5">Ativo</th>
                  <th className="px-4 py-2.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232C3F]/70">
                {filteredModels.map((model) => {
                  const st = statsByModel.get(model.id) || {
                    count: 0,
                    cost: 0,
                    tokens: 0,
                  };
                  const isDefault = model.id === selectedModelId;
                  return (
                    <tr key={model.id} className="hover:bg-[#161C29]/60">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-100 flex items-center gap-2 flex-wrap">
                          <span>{model.name}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#232C3F] text-slate-400">
                            {model.providerId}
                          </span>
                          {model.inputPricePer1M === 0 && (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              $0 API
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {model.description}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {model.contextWindow}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        ${model.inputPricePer1M} / ${model.outputPricePer1M}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        <div>
                          {st.count} reqs · {st.tokens.toLocaleString()} tok
                        </div>
                        <div className="text-emerald-300 text-[11px]">
                          ${st.cost.toFixed(4)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleModelEnabled(model.id)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            model.enabled
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          {model.enabled ? 'Habilitado' : 'Oculto'}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => selectModel(model.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                            isDefault
                              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                              : 'bg-[#161C29] hover:bg-[#1E2738] text-slate-200 border border-[#232C3F]'
                          }`}
                        >
                          {isDefault ? 'Padrão Chatbar' : 'Usar na Chatbar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer tip */}
        <div className="p-3.5 rounded-xl bg-[#111620] border border-[#232C3F] text-[11px] text-slate-400 flex items-center gap-2.5">
          <Brain className="w-4 h-4 text-purple-400 shrink-0" />
          <span>
            Dica: ao clicar em <strong>Sincronizar Cérebro p/ CLAUDE.md + AGENTS.md + GEMINI.md</strong>, suas memórias do Cérebro e o resumo do Obsidian Vault ficam disponíveis automaticamente para o Claude Code, OpenAI Codex e Gemini CLI.
          </span>
        </div>
      </div>
    </div>
  );
}
