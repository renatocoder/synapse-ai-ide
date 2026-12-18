import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  Send,
  Terminal,
  X,
} from 'lucide-react';
import type { ClaudeSendToSessionResponse } from '../../services/desktopBridge';
import { useIDEStore } from '../../store/useIDEStore';
import { FormattedContent } from '../common/FormattedContent';

export function ClaudeHandoffModal() {
  const open = useIDEStore((s) => s.claudeModalOpen);
  const claudeStatus = useIDEStore((s) => s.claudeStatus);
  const selectedClaudeSessionId = useIDEStore((s) => s.selectedClaudeSessionId);
  const claudeHandoffDraft = useIDEStore((s) => s.claudeHandoffDraft);
  const chatMessages = useIDEStore((s) => s.chatMessages);
  const brainMemories = useIDEStore((s) => s.brainMemories);

  const setClaudeModalOpen = useIDEStore((s) => s.setClaudeModalOpen);
  const setSelectedClaudeSessionId = useIDEStore((s) => s.setSelectedClaudeSessionId);
  const refreshClaudeStatus = useIDEStore((s) => s.refreshClaudeStatus);
  const sendToClaudeCodeSession = useIDEStore((s) => s.sendToClaudeCodeSession);

  const [sessionMode, setSessionMode] = useState<'new' | 'resume'>('new');
  const [sessionName, setSessionName] = useState('synapse-ai-ide');
  const [prompt, setPrompt] = useState('');
  const [includeBrain, setIncludeBrain] = useState(true);
  const [includeLastChat, setIncludeLastChat] = useState(false);
  const [executionMode, setExecutionMode] = useState<'direct' | 'background'>('direct');

  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ClaudeSendToSessionResponse | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    if (claudeHandoffDraft.trim()) {
      setPrompt(claudeHandoffDraft);
    } else if (!prompt.trim()) {
      setPrompt(
        'Leia o CLAUDE.md e o contexto atual do Synapse AI IDE e ajude a continuar a implementação.'
      );
    }
    if (claudeStatus.sessions.length > 0 && selectedClaudeSessionId) {
      setSessionMode('resume');
    } else {
      setSessionMode('new');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, claudeHandoffDraft]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setClaudeModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setClaudeModalOpen]);

  if (!open) return null;

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshClaudeStatus();
    setRefreshing(false);
  };

  const buildEffectivePrompt = (): string => {
    const base = prompt.trim();
    if (!includeLastChat) return base;
    const recent = chatMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-4);
    if (recent.length === 0) return base;
    const transcript = recent
      .map(
        (m) =>
          `${m.role === 'user' ? 'Usuário' : 'Assistente'}: ${m.content.slice(0, 600)}`
      )
      .join('\n\n');
    return `${base}\n\n--- Último Contexto da Chatbar Synapse ---\n${transcript}`;
  };

  const handleSend = async () => {
    const finalPrompt = buildEffectivePrompt();
    if (!finalPrompt || sending) return;

    setSending(true);
    setResult(null);
    const res = await sendToClaudeCodeSession({
      prompt: finalPrompt,
      sessionId: sessionMode === 'resume' ? selectedClaudeSessionId : undefined,
      sessionName: sessionMode === 'new' ? sessionName.trim() || 'synapse-ai-ide' : undefined,
      background: executionMode === 'background',
      includeBrain,
    });
    setResult(res);
    setSending(false);
  };

  const handleCopy = (label: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedCmd(label);
    setTimeout(() => setCopiedCmd(null), 1600);
  };

  const returnedSessionId = result?.sessionId || (sessionMode === 'resume' ? selectedClaudeSessionId : '');
  const resumeCmd = returnedSessionId
    ? `claude --resume ${returnedSessionId}`
    : sessionName.trim()
    ? `claude --resume ${sessionName.trim()}`
    : 'claude --continue';
  const attachCmd = returnedSessionId
    ? `claude attach ${returnedSessionId}`
    : sessionName.trim()
    ? `claude attach ${sessionName.trim()}`
    : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setClaudeModalOpen(false)}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#111620] border border-[#2B364D] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#0D1119] border-b border-[#232C3F] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500/20 to-indigo-500/20 border border-amber-500/35 flex items-center justify-center">
              <Terminal className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Enviar para Sessão do Claude Code
              </h2>
              <p className="text-[11px] text-slate-400">
                Handoff direto via CLI local (claude.exe) com sincronização automática do Cérebro
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setClaudeModalOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#161C29]"
            aria-label="Fechar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Live CLI Status Strip */}
          <div className="p-3 rounded-xl bg-[#0B0E14] border border-[#232C3F] flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              {claudeStatus.available ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <div className="min-w-0 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-slate-100">
                    {claudeStatus.available
                      ? `Claude Code ${claudeStatus.version ? `v${claudeStatus.version}` : 'detectado'}`
                      : 'Claude Code CLI indisponível neste modo'}
                  </span>
                  {claudeStatus.subscriptionType && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-mono uppercase">
                      {claudeStatus.subscriptionType}
                    </span>
                  )}
                  <span className="text-[10px] font-mono text-slate-400">
                    {claudeStatus.sessions.length} sessões locais
                  </span>
                </div>
                <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                  {claudeStatus.binaryPath ||
                    'Execute no Desktop App Electron (npm run dev) para detectar claude.exe'}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
              className="px-2.5 py-1 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#2B364D] text-[11px] text-slate-200 flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-3 h-3 text-cyan-400 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>

          {/* Session Mode Selector */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSessionMode('new')}
                className={`px-3 py-2 rounded-xl border text-xs font-medium text-left transition-colors ${
                  sessionMode === 'new'
                    ? 'bg-indigo-500/15 border-indigo-500/50 text-indigo-200'
                    : 'bg-[#0D1119] border-[#232C3F] text-slate-400 hover:text-slate-200'
                }`}
              >
                <div>Nova Sessão Nomeada</div>
                <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                  Cria sessão identificada (ex.: synapse-ai-ide)
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSessionMode('resume')}
                className={`px-3 py-2 rounded-xl border text-xs font-medium text-left transition-colors ${
                  sessionMode === 'resume'
                    ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200'
                    : 'bg-[#0D1119] border-[#232C3F] text-slate-400 hover:text-slate-200'
                }`}
              >
                <div>Continuar Sessão Existente</div>
                <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                  {claudeStatus.sessions.length > 0
                    ? `${claudeStatus.sessions.length} sessões em ~/.claude/projects`
                    : 'Nenhuma sessão listada ainda'}
                </div>
              </button>
            </div>

            {sessionMode === 'new' ? (
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Nome da Sessão
                </label>
                <input
                  value={sessionName}
                  onChange={(e) => setSessionName(e.target.value)}
                  placeholder="synapse-ai-ide"
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0E14] border border-[#232C3F] text-xs font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Selecionar Sessão Local (~/.claude/projects/)
                </label>
                {claudeStatus.sessions.length > 0 ? (
                  <select
                    value={selectedClaudeSessionId}
                    onChange={(e) => setSelectedClaudeSessionId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {claudeStatus.sessions.map((sess) => (
                      <option key={sess.sessionId} value={sess.sessionId}>
                        [{sess.project}] {sess.summary || sess.sessionId.slice(0, 12)} ·{' '}
                        {new Date(sess.updatedAt).toLocaleString('pt-BR')}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={selectedClaudeSessionId}
                    onChange={(e) => setSelectedClaudeSessionId(e.target.value)}
                    placeholder="Cole o sessionId manualmente..."
                    className="w-full px-3 py-2 rounded-xl bg-[#0B0E14] border border-[#232C3F] text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                )}
              </div>
            )}
          </div>

          {/* Prompt */}
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Prompt / Instrução para o Claude Code
            </label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Descreva a tarefa que deseja delegar à sessão do Claude Code..."
              className="w-full px-3 py-2 rounded-xl bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 resize-y"
            />
          </div>

          {/* Options & Execution Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-[#0D1119] border border-[#232C3F] space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Contexto Incluído
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeBrain}
                  onChange={(e) => setIncludeBrain(e.target.checked)}
                  className="accent-purple-500"
                />
                <Brain className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                <span>
                  Incluir Cérebro Synapse (<code className="font-mono text-cyan-300">CLAUDE.md</code> · {brainMemories.length})
                </span>
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeLastChat}
                  onChange={(e) => setIncludeLastChat(e.target.checked)}
                  className="accent-indigo-500"
                />
                <span>Enviar última conversa/contexto da Chatbar</span>
              </label>
            </div>

            <div className="p-3 rounded-xl bg-[#0D1119] border border-[#232C3F] space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Modo de Execução
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setExecutionMode('direct')}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                    executionMode === 'direct'
                      ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-200'
                      : 'bg-[#0B0E14] border-[#232C3F] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Execução Direta
                </button>
                <button
                  type="button"
                  onClick={() => setExecutionMode('background')}
                  className={`flex-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                    executionMode === 'background'
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                      : 'bg-[#0B0E14] border-[#232C3F] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Background (--bg)
                </button>
              </div>
              <p className="text-[10px] text-slate-500">
                {executionMode === 'direct'
                  ? 'Aguarda a resposta do Claude Code e exibe o resultado aqui.'
                  : 'Dispara sessão em segundo plano para você anexar pelo terminal.'}
              </p>
            </div>
          </div>

          {/* Live Output & Commands */}
          {result && (
            <div
              className={`p-4 rounded-xl border space-y-3 ${
                result.ok
                  ? 'bg-emerald-500/5 border-emerald-500/35'
                  : 'bg-rose-500/5 border-rose-500/35'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {result.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400" />
                  )}
                  <span className={result.ok ? 'text-emerald-200' : 'text-rose-200'}>
                    {result.ok
                      ? 'Enviado com sucesso para o Claude Code!'
                      : 'Falha ao enviar para o Claude Code'}
                  </span>
                </div>
                {result.sessionId && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#0B0E14] border border-[#232C3F] text-cyan-300">
                    sessionId: {result.sessionId}
                  </span>
                )}
              </div>

              {result.error && (
                <div className="text-xs text-rose-300 font-mono bg-[#0B0E14] p-2.5 rounded-lg border border-rose-500/30">
                  {result.error}
                </div>
              )}

              {result.output && (
                <div className="p-3 rounded-lg bg-[#0B0E14] border border-[#232C3F] max-h-48 overflow-y-auto">
                  <FormattedContent content={result.output} />
                </div>
              )}

              {/* Copyable terminal commands */}
              {result.ok && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Continuar no Terminal
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {[
                      { id: 'resume', label: 'Retomar sessão', cmd: resumeCmd },
                      ...(attachCmd
                        ? [{ id: 'attach', label: 'Anexar sessão', cmd: attachCmd }]
                        : []),
                      ...(result.command && result.command !== resumeCmd && result.command !== attachCmd
                        ? [{ id: 'raw', label: 'Comando executado', cmd: result.command }]
                        : []),
                    ].map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F]"
                      >
                        <code className="text-[11px] font-mono text-cyan-300 truncate">
                          {entry.cmd}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy(entry.id, entry.cmd)}
                          className="px-2 py-0.5 rounded bg-[#161C29] hover:bg-[#1E2738] text-[10px] text-slate-200 flex items-center gap-1 shrink-0"
                        >
                          {copiedCmd === entry.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copiar
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#0D1119] border-t border-[#232C3F] flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            {includeBrain
              ? 'CLAUDE.md será atualizado antes do disparo.'
              : 'CLAUDE.md não será modificado.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setClaudeModalOpen(false)}
              className="px-3.5 py-1.5 rounded-xl bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-xs text-slate-300"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={!prompt.trim() || sending}
              onClick={() => void handleSend()}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 shadow-md shadow-indigo-500/20"
            >
              {sending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{sending ? 'Enviando...' : 'Enviar p/ Claude Code'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
