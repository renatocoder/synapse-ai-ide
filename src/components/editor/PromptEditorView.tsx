import { useEffect, useState } from 'react';
import {
  FileCode2,
  FolderOpen,
  Paperclip,
  Plus,
  Save,
  Terminal,
  X,
} from 'lucide-react';
import { estimateTokens } from '../../services/aiClient';
import { desktopBridge } from '../../services/desktopBridge';
import { useIDEStore } from '../../store/useIDEStore';
import { toast } from '../../store/useToastStore';

export function PromptEditorView() {
  const files = useIDEStore((s) => s.files);
  const openTabIds = useIDEStore((s) => s.openTabIds);
  const activeFileId = useIDEStore((s) => s.activeFileId);
  const attachedFileIds = useIDEStore((s) => s.attachedFileIds);

  const openFile = useIDEStore((s) => s.openFile);
  const closeTab = useIDEStore((s) => s.closeTab);
  const updateFileContent = useIDEStore((s) => s.updateFileContent);
  const saveFile = useIDEStore((s) => s.saveFile);
  const createFile = useIDEStore((s) => s.createFile);
  const openLocalFolder = useIDEStore((s) => s.openLocalFolder);
  const toggleAttachFile = useIDEStore((s) => s.toggleAttachFile);
  const setActiveView = useIDEStore((s) => s.setActiveView);
  const setClaudeModalOpen = useIDEStore((s) => s.setClaudeModalOpen);

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const activeFile = files.find((f) => f.id === activeFileId);
  const openTabs = files.filter((f) => openTabIds.includes(f.id));

  const handleSaveActive = async () => {
    if (!activeFile) return;
    await saveFile(activeFile.id);
    toast({
      title: 'Arquivo salvo',
      description: activeFile.path,
      variant: 'success',
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && activeFile) {
        e.preventDefault();
        void saveFile(activeFile.id);
        toast({
          title: 'Arquivo salvo',
          description: activeFile.path,
          variant: 'success',
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFile, saveFile]);

  const lines = activeFile ? activeFile.content.split('\n') : [];
  const tokenEstimate = activeFile ? estimateTokens(activeFile.content) : 0;
  const isAttached = activeFile ? attachedFileIds.includes(activeFile.id) : false;

  return (
    <div className="h-full flex flex-col bg-[#0B0E14] overflow-hidden pb-16">
      {/* Tab Bar + Actions */}
      <div className="bg-[#111620] border-b border-[#232C3F] px-3 py-1.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto">
          {openTabs.map((tab) => {
            const active = tab.id === activeFileId;
            return (
              <div
                key={tab.id}
                onClick={() => openFile(tab.id)}
                className={`group flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs cursor-pointer shrink-0 transition-colors ${
                  active
                    ? 'bg-[#1B2333] text-slate-100 border border-[#2D384F]'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#161C29]'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 text-indigo-400" />
                <span>{tab.name}</span>
                {tab.dirty && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  className="opacity-60 hover:opacity-100 text-slate-400 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          {creating ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newName.trim()) createFile(newName);
                setNewName('');
                setCreating(false);
              }}
              className="flex items-center gap-1 ml-1"
            >
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onBlur={() => setCreating(false)}
                placeholder="nome-arquivo.md"
                className="px-2 py-1 rounded bg-[#0B0E14] border border-indigo-500 text-xs text-slate-100 focus:outline-none w-36"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="px-2 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-100 hover:bg-[#161C29] flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {desktopBridge.isElectron && (
            <button
              type="button"
              onClick={() => void openLocalFolder()}
              className="px-2.5 py-1 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-xs text-slate-200 flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-300" />
              <span>Abrir Pasta</span>
            </button>
          )}

          {activeFile && (
            <>
              <button
                type="button"
                onClick={() =>
                  setClaudeModalOpen(
                    true,
                    `Revise e aprimore o arquivo "${activeFile.path}":\n\n\`\`\`${activeFile.language}\n${activeFile.content.slice(
                      0,
                      2000
                    )}\n\`\`\``
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-xs text-amber-200 flex items-center gap-1.5"
              >
                <Terminal className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Claude Code</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!isAttached) toggleAttachFile(activeFile.id);
                  setActiveView('studio');
                }}
                className={`px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1.5 ${
                  isAttached
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                    : 'bg-[#161C29] hover:bg-[#1E2738] border-[#232C3F] text-slate-200'
                }`}
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>{isAttached ? 'Anexado à Chatbar' : 'Enviar para Chatbar'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveActive()}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs text-white flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Editor Surface */}
      {activeFile ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 flex min-h-0 overflow-hidden bg-[#0B0E14]">
            {/* Line Numbers */}
            <div className="w-12 py-4 bg-[#0D1119] border-r border-[#232C3F] text-right pr-3 font-mono text-xs text-slate-600 select-none overflow-hidden">
              {lines.map((_, idx) => (
                <div key={idx} className="leading-6">
                  {idx + 1}
                </div>
              ))}
            </div>

            <textarea
              value={activeFile.content}
              onChange={(e) => updateFileContent(activeFile.id, e.target.value)}
              spellCheck={false}
              className="flex-1 bg-transparent p-4 font-mono text-[13px] leading-6 text-slate-100 focus:outline-none resize-none overflow-y-auto"
            />
          </div>

          <div className="px-4 py-1.5 bg-[#111620] border-t border-[#232C3F] flex items-center justify-between text-[11px] font-mono text-slate-400">
            <span>
              {activeFile.path} · {activeFile.language.toUpperCase()}
            </span>
            <span>
              {lines.length} linhas · {activeFile.content.length} chars · ~{tokenEstimate} tokens
            </span>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
          Selecione um arquivo na barra lateral ou crie um novo prompt.
        </div>
      )}
    </div>
  );
}
