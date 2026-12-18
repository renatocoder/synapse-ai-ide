import { useEffect, useState } from 'react';
import { BrainView } from './components/brain/BrainView';
import { CentralChatBar } from './components/chat/CentralChatBar';
import { ClaudeHandoffModal } from './components/claude/ClaudeHandoffModal';
import { CommandPalette } from './components/common/CommandPalette';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ShortcutCheatSheetModal } from './components/common/ShortcutCheatSheetModal';
import { ToastContainer } from './components/common/ToastContainer';
import { PromptEditorView } from './components/editor/PromptEditorView';
import { ActivityBar } from './components/layout/ActivityBar';
import { Sidebar } from './components/layout/Sidebar';
import { StatusBar } from './components/layout/StatusBar';
import { TitleBar } from './components/layout/TitleBar';
import { ModelsView } from './components/models/ModelsView';
import { UsageDashboard } from './components/usage/UsageDashboard';
import { ObsidianVaultView } from './components/vault/ObsidianVaultView';
import { WorkflowCanvas } from './components/workflows/WorkflowCanvas';
import { useIDEStore } from './store/useIDEStore';

function SynapseIDEShell() {
  const activeView = useIDEStore((s) => s.activeView);
  const dockedChatOpen = useIDEStore((s) => s.dockedChatOpen);
  const commandPaletteOpen = useIDEStore((s) => s.commandPaletteOpen);

  const hydrate = useIDEStore((s) => s.hydrate);
  const setActiveView = useIDEStore((s) => s.setActiveView);
  const toggleSidebar = useIDEStore((s) => s.toggleSidebar);
  const setDockedChatOpen = useIDEStore((s) => s.setDockedChatOpen);
  const setCommandPaletteOpen = useIDEStore((s) => s.setCommandPaletteOpen);

  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      } else if (key === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (key === 'l') {
        e.preventDefault();
        if (activeView === 'studio') return;
        setDockedChatOpen(!dockedChatOpen);
      } else if (key === '/' || key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (key === '1') {
        e.preventDefault();
        setActiveView('studio');
      } else if (key === '2') {
        e.preventDefault();
        setActiveView('workflows');
      } else if (key === '3') {
        e.preventDefault();
        setActiveView('models');
      } else if (key === '4') {
        e.preventDefault();
        setActiveView('usage');
      } else if (key === '5') {
        e.preventDefault();
        setActiveView('editor');
      } else if (key === '6') {
        e.preventDefault();
        setActiveView('brain');
      } else if (key === '7') {
        e.preventDefault();
        setActiveView('vault');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeView,
    commandPaletteOpen,
    dockedChatOpen,
    setActiveView,
    setCommandPaletteOpen,
    setDockedChatOpen,
    toggleSidebar,
  ]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0E14] text-slate-100 overflow-hidden">
      <TitleBar />

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <ActivityBar />
        <Sidebar />

        <main className="flex-1 min-w-0 min-h-0 relative overflow-hidden">
          {activeView === 'studio' && <CentralChatBar mode="center-stage" />}
          {activeView === 'workflows' && <WorkflowCanvas />}
          {activeView === 'brain' && <BrainView />}
          {activeView === 'vault' && <ObsidianVaultView />}
          {activeView === 'models' && <ModelsView />}
          {activeView === 'usage' && <UsageDashboard />}
          {activeView === 'editor' && <PromptEditorView />}

          {activeView !== 'studio' && activeView !== 'vault' && (
            <CentralChatBar mode="docked" />
          )}
        </main>
      </div>

      <StatusBar onOpenShortcuts={() => setShortcutsOpen(true)} />
      <CommandPalette onOpenShortcuts={() => setShortcutsOpen(true)} />
      <ClaudeHandoffModal />
      <ShortcutCheatSheetModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
      <ToastContainer />
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <SynapseIDEShell />
    </ErrorBoundary>
  );
}

export default App;
