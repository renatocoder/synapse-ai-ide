import {
  BookOpen,
  Brain,
  CheckCircle2,
  Cpu,
  FileText,
  FolderOpen,
  GitBranch,
  Play,
  Plus,
  Terminal,
} from 'lucide-react';
import { desktopBridge } from '../../services/desktopBridge';
import { useIDEStore } from '../../store/useIDEStore';
import { useVaultStore } from '../../store/useVaultStore';
import type { ProviderConfig } from '../../types/ide';

function isProviderConnected(provider?: ProviderConfig): boolean {
  if (!provider || !provider.enabled) return false;
  if (
    provider.id === 'ollama' ||
    provider.id === 'claude-code' ||
    provider.id === 'codex-cli' ||
    provider.id === 'gemini-cli'
  ) {
    return provider.status === 'connected';
  }
  if (provider.id === 'custom') {
    return Boolean(provider.apiKey.trim() || provider.baseUrl.trim());
  }
  return Boolean(provider.apiKey.trim());
}

export function Sidebar() {
  const sidebarOpen = useIDEStore((s) => s.sidebarOpen);
  const activeView = useIDEStore((s) => s.activeView);
  const workflows = useIDEStore((s) => s.workflows);
  const activeWorkflowId = useIDEStore((s) => s.activeWorkflowId);
  const runningWorkflowId = useIDEStore((s) => s.runningWorkflowId);
  const models = useIDEStore((s) => s.models);
  const providers = useIDEStore((s) => s.providers);
  const selectedModelId = useIDEStore((s) => s.selectedModelId);
  const files = useIDEStore((s) => s.files);
  const activeFileId = useIDEStore((s) => s.activeFileId);
  const workspaceName = useIDEStore((s) => s.workspaceName);
  const brainConfig = useIDEStore((s) => s.brainConfig);
  const brainMemories = useIDEStore((s) => s.brainMemories);
  const claudeStatus = useIDEStore((s) => s.claudeStatus);
  const vaultNotes = useVaultStore((s) => s.notes);

  const selectWorkflow = useIDEStore((s) => s.selectWorkflow);
  const setActiveView = useIDEStore((s) => s.setActiveView);
  const runWorkflow = useIDEStore((s) => s.runWorkflow);
  const addWorkflow = useIDEStore((s) => s.addWorkflow);
  const selectModel = useIDEStore((s) => s.selectModel);
  const openFile = useIDEStore((s) => s.openFile);
  const openLocalFolder = useIDEStore((s) => s.openLocalFolder);
  const createFile = useIDEStore((s) => s.createFile);
  const setClaudeModalOpen = useIDEStore((s) => s.setClaudeModalOpen);

  if (!sidebarOpen) return null;

  const handleCreateWorkflow = () => {
    const id = addWorkflow(`Workflow ${workflows.length + 1}`);
    selectWorkflow(id);
    setActiveView('workflows');
  };

  return (
    <aside className="w-64 bg-[#111620] border-r border-[#232C3F] flex flex-col shrink-0 overflow-hidden select-none">
      {/* Workspace header */}
      <div className="px-3 py-2.5 border-b border-[#232C3F] flex items-center justify-between">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
            Workspace
          </div>
          <div className="text-xs font-medium text-slate-200 truncate">{workspaceName}</div>
        </div>
        {desktopBridge.isElectron && (
          <button
            type="button"
            onClick={() => void openLocalFolder()}
            title="Abrir pasta local"
            className="p-1.5 rounded-md bg-[#161C29] hover:bg-[#1E2638] border border-[#232C3F] text-slate-300 transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Quick Cognitive & Bridge Strip */}
      <div className="px-2 py-2 border-b border-[#232C3F] space-y-1">
        <button
          type="button"
          onClick={() => setActiveView('brain')}
          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
            activeView === 'brain'
              ? 'bg-purple-500/20 border-purple-500/45 text-purple-200'
              : 'bg-[#141A26] hover:bg-[#1A2233] border-[#232C3F] text-slate-200'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Brain className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            <span className="truncate font-medium">Cérebro Synapse</span>
          </span>
          <span
            className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
              brainConfig.enabled
                ? 'bg-purple-500/20 text-purple-300'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            {brainMemories.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('vault')}
          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
            activeView === 'vault'
              ? 'bg-cyan-500/20 border-cyan-500/45 text-cyan-200'
              : 'bg-[#141A26] hover:bg-[#1A2233] border-[#232C3F] text-slate-200'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate font-medium">Obsidian Vault</span>
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-300">
            {vaultNotes.length} notas
          </span>
        </button>

        <button
          type="button"
          onClick={() => setClaudeModalOpen(true)}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-amber-200 transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Terminal className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="truncate font-medium">Claude Code Bridge</span>
          </span>
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              claudeStatus.available ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-2 space-y-4">
        {/* Section: Workflows */}
        <div>
          <div className="px-3 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Workflows
            </span>
            <button
              type="button"
              onClick={handleCreateWorkflow}
              title="Novo Workflow"
              className="p-0.5 rounded hover:bg-[#1B2333] text-slate-400 hover:text-slate-100"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-0.5 px-1.5">
            {workflows.map((wf) => {
              const active = wf.id === activeWorkflowId;
              const isRunning = wf.id === runningWorkflowId;
              return (
                <div
                  key={wf.id}
                  className={`group flex items-center justify-between px-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                    active
                      ? 'bg-indigo-500/15 text-indigo-200 border border-indigo-500/30'
                      : 'text-slate-300 hover:bg-[#161C29] border border-transparent'
                  }`}
                  onClick={() => {
                    selectWorkflow(wf.id);
                    setActiveView('workflows');
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <GitBranch
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isRunning ? 'text-cyan-400 animate-spin' : 'text-indigo-400'
                      }`}
                    />
                    <span className="truncate">{wf.name}</span>
                  </div>
                  <button
                    type="button"
                    title="Executar Workflow"
                    onClick={(e) => {
                      e.stopPropagation();
                      selectWorkflow(wf.id);
                      setActiveView('workflows');
                      void runWorkflow(wf.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-indigo-500/30 text-cyan-300 transition-opacity"
                  >
                    <Play className="w-3 h-3 fill-current" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Section: AI Models */}
        <div>
          <div className="px-3 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              IAs que Uso
            </span>
            <button
              type="button"
              onClick={() => setActiveView('models')}
              className="text-[10px] text-indigo-400 hover:text-indigo-300"
            >
              Configurar
            </button>
          </div>
          <div className="space-y-0.5 px-1.5">
            {models
              .filter((m) => m.enabled)
              .map((model) => {
                const provider = providers.find((p) => p.id === model.providerId);
                const isLive = isProviderConnected(provider);
                const isSelected = model.id === selectedModelId;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => selectModel(model.id)}
                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#1B2333] text-slate-100 border border-[#2D384F]'
                        : 'text-slate-300 hover:bg-[#161C29] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          isLive ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span className="truncate">{model.name}</span>
                    </span>
                    {isSelected ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    ) : (
                      <span className="text-[10px] text-slate-500 font-mono">
                        {model.contextWindow}
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>

        {/* Section: Files & Prompts */}
        <div>
          <div className="px-3 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Arquivos & Prompts
            </span>
            <button
              type="button"
              onClick={() => createFile(`prompt-${files.length + 1}.md`)}
              title="Novo arquivo de prompt"
              className="p-0.5 rounded hover:bg-[#1B2333] text-slate-400 hover:text-slate-100"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-0.5 px-1.5">
            {files.map((file) => {
              const active = file.id === activeFileId;
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => openFile(file.id)}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs transition-colors ${
                    active
                      ? 'bg-[#1B2333] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-[#161C29]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">{file.path}</span>
                  </span>
                  {file.dirty && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer quick hint */}
      <div className="px-3 py-2 border-t border-[#232C3F] text-[10px] text-slate-500 flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <Cpu className="w-3 h-3 text-indigo-400" />
          Ponte Universal
        </span>
        <span className="font-mono">Ctrl+7 Vault</span>
      </div>
    </aside>
  );
}
