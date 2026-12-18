import { Component, type ErrorInfo, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  LayoutDashboard,
  RotateCcw,
  Terminal,
} from 'lucide-react';
import { useIDEStore } from '../../store/useIDEStore';

export interface ErrorBoundaryProps {
  children: ReactNode;
  onResetLayout?: () => void;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showStack: boolean;
  copied: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      showStack: true,
      copied: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    // Keep diagnostic trail in DevTools / Electron console
    console.error('[Synapse ErrorBoundary] Render crash capturado:', error, errorInfo);
    this.props.onError?.(error, errorInfo);
  }

  componentWillUnmount(): void {
    if (this.copyTimer) {
      clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
  }

  private handleReload = (): void => {
    try {
      window.location.reload();
    } catch {
      this.setState({
        hasError: false,
        error: null,
        errorInfo: null,
        copied: false,
      });
    }
  };

  private handleResetLayout = (): void => {
    try {
      if (this.props.onResetLayout) {
        this.props.onResetLayout();
      } else {
        const state = useIDEStore.getState();
        state.setActiveView('studio');
        state.setDockedChatOpen(false);
        state.setCommandPaletteOpen(false);
        if (!state.sidebarOpen) {
          state.toggleSidebar();
        }
      }
    } catch (resetErr) {
      console.error('[Synapse ErrorBoundary] Falha ao resetar layout:', resetErr);
    }

    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      showStack: true,
      copied: false,
    });
  };

  private handleCopyDiagnostics = (): void => {
    const { error, errorInfo } = this.state;
    const report = [
      '=== Synapse AI IDE — Relatório de Erro ===',
      `Data: ${new Date().toISOString()}`,
      `Erro: ${error?.name || 'Error'}: ${error?.message || 'Erro desconhecido'}`,
      '',
      '--- Stack Trace ---',
      error?.stack || '(indisponível)',
      '',
      '--- Component Stack ---',
      errorInfo?.componentStack?.trim() || '(indisponível)',
    ].join('\n');

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(report).then(() => {
        this.setState({ copied: true });
        if (this.copyTimer) clearTimeout(this.copyTimer);
        this.copyTimer = setTimeout(() => {
          this.setState({ copied: false });
        }, 2200);
      });
    }
  };

  private toggleStack = (): void => {
    this.setState((prev) => ({ showStack: !prev.showStack }));
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { error, errorInfo, showStack, copied } = this.state;
    const errorName = error?.name || 'UnexpectedRenderError';
    const errorMessage =
      error?.message || 'Ocorreu uma exceção inesperada durante a renderização da interface.';
    const stackText = error?.stack?.trim() || 'Stack trace indisponível neste ambiente.';
    const componentStack = errorInfo?.componentStack?.trim();

    return (
      <div
        role="alert"
        className="h-screen w-screen bg-[#0B0E14] text-slate-100 flex items-center justify-center p-6 overflow-auto select-text"
      >
        <div className="w-full max-w-2xl bg-[#111620] border border-[#232C3F] rounded-2xl shadow-2xl overflow-hidden">
          {/* Top severity bar */}
          <div className="h-1 w-full bg-gradient-to-r from-rose-500 via-amber-500 to-indigo-500" />

          <div className="p-6 sm:p-7 space-y-5">
            {/* Header */}
            <div className="flex items-start gap-4">
              <div className="shrink-0 w-11 h-11 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-400/90 mb-1">
                  <span>Synapse AI IDE</span>
                  <span className="text-slate-600">•</span>
                  <span>Recuperação de Interface</span>
                </div>
                <h1 className="text-lg sm:text-xl font-semibold text-slate-100 leading-snug">
                  {this.props.fallbackTitle || 'A interface encontrou um erro inesperado'}
                </h1>
                <p className="text-sm text-slate-400 mt-1 leading-relaxed">
                  O erro foi isolado automaticamente para evitar tela branca e proteger seus dados
                  locais. Você pode restaurar o layout para o Studio ou recarregar o aplicativo.
                </p>
              </div>
            </div>

            {/* Error summary box */}
            <div className="rounded-xl bg-[#0B0E14] border border-rose-500/25 px-4 py-3">
              <div className="text-xs font-mono font-semibold text-rose-400">{errorName}</div>
              <div className="text-sm font-mono text-slate-200 mt-1 break-words">
                {errorMessage}
              </div>
            </div>

            {/* Collapsible stack viewer */}
            <div className="rounded-xl bg-[#0B0E14] border border-[#232C3F] overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#161C29]/70 border-b border-[#232C3F]">
                <button
                  type="button"
                  onClick={this.toggleStack}
                  className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-slate-100 transition-colors"
                >
                  <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Detalhes Técnicos (Stack Trace)</span>
                  {showStack ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={this.handleCopyDiagnostics}
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-[#111620] hover:bg-[#1E2638] border border-[#232C3F] text-slate-300 hover:text-slate-100 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      <span>Copiar Stack</span>
                    </>
                  )}
                </button>
              </div>

              {showStack && (
                <div className="max-h-56 overflow-auto p-3.5 space-y-3 font-mono text-[11px] leading-relaxed text-slate-300">
                  <pre className="whitespace-pre-wrap break-words text-rose-200/90">{stackText}</pre>
                  {componentStack && (
                    <div className="pt-3 border-t border-[#232C3F]">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">
                        Árvore de Componentes React
                      </div>
                      <pre className="whitespace-pre-wrap break-words text-slate-400">
                        {componentStack}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Recovery actions */}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-[#161C29] hover:bg-[#1E2638] border border-[#232C3F] text-slate-200 hover:text-white transition-colors"
              >
                <RotateCcw className="w-4 h-4 text-cyan-400" />
                <span>Recarregar Interface</span>
              </button>

              <button
                type="button"
                onClick={this.handleResetLayout}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 transition-colors"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>Resetar Layout / Voltar ao Studio</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
