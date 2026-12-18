import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  AlertCircle,
  Bot,
  Brain,
  CheckCircle2,
  Database,
  FileText,
  Flag,
  GitFork,
  Globe,
  Loader2,
  SkipForward,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import { useIDEStore } from '../../store/useIDEStore';
import type { WorkflowNode, WorkflowNodeKind, WorkflowToolType } from '../../types/ide';

const KIND_STYLES: Record<
  WorkflowNodeKind,
  { badge: string; border: string; headerBg: string; icon: typeof Bot; label: string }
> = {
  trigger: {
    badge: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/30',
    border: 'border-cyan-500/40',
    headerBg: 'bg-cyan-500/10',
    icon: Zap,
    label: 'TRIGGER',
  },
  llm: {
    badge: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/30',
    border: 'border-indigo-500/40',
    headerBg: 'bg-indigo-500/10',
    icon: Bot,
    label: 'LLM AGENT',
  },
  tool: {
    badge: 'text-amber-300 bg-amber-500/15 border-amber-500/30',
    border: 'border-amber-500/40',
    headerBg: 'bg-amber-500/10',
    icon: Wrench,
    label: 'TOOL',
  },
  condition: {
    badge: 'text-purple-300 bg-purple-500/15 border-purple-500/30',
    border: 'border-purple-500/40',
    headerBg: 'bg-purple-500/10',
    icon: GitFork,
    label: 'CONDITION',
  },
  output: {
    badge: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
    border: 'border-emerald-500/40',
    headerBg: 'bg-emerald-500/10',
    icon: Flag,
    label: 'OUTPUT',
  },
};

const TOOL_TYPE_META: Record<
  WorkflowToolType,
  { label: string; icon: typeof Globe; cls: string }
> = {
  http: {
    label: 'HTTP',
    icon: Globe,
    cls: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/35',
  },
  shell: {
    label: 'SHELL',
    icon: Terminal,
    cls: 'text-amber-300 bg-amber-500/15 border-amber-500/35',
  },
  readFile: {
    label: 'FILE',
    icon: FileText,
    cls: 'text-indigo-300 bg-indigo-500/15 border-indigo-500/35',
  },
  vector: {
    label: 'BRAIN RAG',
    icon: Database,
    cls: 'text-purple-300 bg-purple-500/15 border-purple-500/35',
  },
};

export function CustomWorkflowNode({ id, data, selected }: NodeProps<WorkflowNode>) {
  const models = useIDEStore((s) => s.models);
  const style = KIND_STYLES[data.kind] || KIND_STYLES.llm;
  const Icon = style.icon;
  const model = data.modelId ? models.find((m) => m.id === data.modelId) : undefined;

  const isRunning = data.status === 'running';
  const isSuccess = data.status === 'success';
  const isError = data.status === 'error';
  const isSkipped = data.status === 'skipped';

  const toolType: WorkflowToolType = data.toolType || 'vector';
  const toolMeta = TOOL_TYPE_META[toolType] || TOOL_TYPE_META.vector;
  const ToolIcon = toolMeta.icon;

  const toolPreview =
    toolType === 'http'
      ? `${data.httpMethod || 'GET'} ${data.httpUrl || '(configure URL)'}`
      : toolType === 'shell'
      ? data.shellCommand || data.toolName || '(configure comando)'
      : toolType === 'readFile'
      ? data.filePath || '(configure arquivo)'
      : data.toolName || 'synapse.brain_rag()';

  const conditionDisplay = data.conditionOperator
    ? data.conditionOperator === 'non_empty'
      ? 'non_empty(input)'
      : `${data.conditionOperator}("${data.conditionValue || ''}")`
    : data.conditionExpr || 'non_empty(input)';

  return (
    <div
      className={`w-64 rounded-xl bg-[#141A26] border transition-all shadow-lg relative ${
        isSkipped
          ? 'opacity-55 border-dashed border-slate-500/80'
          : selected
          ? 'border-cyan-400 ring-2 ring-cyan-400/25'
          : isRunning
          ? 'border-cyan-400 node-running-glow'
          : isSuccess
          ? 'border-emerald-500/70'
          : isError
          ? 'border-rose-500/70'
          : style.border
      }`}
    >
      {data.kind !== 'trigger' && (
        <Handle
          type="target"
          position={Position.Left}
          className="!w-3 !h-3 !bg-[#161C29] !border-2 !border-indigo-400"
        />
      )}

      {/* Header */}
      <div
        className={`px-3 py-2 rounded-t-xl border-b border-[#232C3F] flex items-center justify-between gap-1.5 ${style.headerBg}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="w-3.5 h-3.5 shrink-0 text-slate-200" />
          <span className="text-xs font-semibold text-slate-100 truncate">
            {data.label}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {data.kind === 'llm' && data.useBrain && (
            <span
              title="Cérebro Synapse (Memória + RAG) ativo neste nó"
              className="p-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300"
            >
              <Brain className="w-3 h-3" />
            </span>
          )}
          {isRunning && <Loader2 className="w-3.5 h-3.5 text-cyan-300 animate-spin" />}
          {isSuccess && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
          {isError && <AlertCircle className="w-3.5 h-3.5 text-rose-400" />}
          {isSkipped && <SkipForward className="w-3.5 h-3.5 text-slate-400" />}

          {isSkipped ? (
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded border text-slate-300 bg-slate-700/60 border-slate-500/60">
              SKIPPED
            </span>
          ) : (
            <span
              className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${style.badge}`}
            >
              {style.label}
            </span>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-3 space-y-2 text-[11px]">
        {model && (
          <div className="flex items-center justify-between px-2 py-1 rounded-md bg-[#0B0E14] border border-[#232C3F]">
            <span className="text-indigo-300 font-medium truncate">{model.name}</span>
            <span className="text-[10px] font-mono text-slate-500">
              T={data.temperature ?? 0.3}
            </span>
          </div>
        )}

        {data.kind === 'tool' && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border ${toolMeta.cls}`}
              >
                <ToolIcon className="w-2.5 h-2.5" />
                {toolMeta.label}
              </span>
            </div>
            <div className="px-2 py-1 rounded-md bg-[#0B0E14] border border-[#232C3F] font-mono text-[10px] text-amber-300 truncate">
              {toolPreview}
            </div>
          </div>
        )}

        {data.kind === 'condition' && (
          <div className="px-2 py-1 rounded-md bg-[#0B0E14] border border-[#232C3F] font-mono text-[10px] text-purple-300 truncate">
            if ({conditionDisplay})
          </div>
        )}

        <p className="text-slate-400 line-clamp-2 leading-snug">
          {data.prompt || data.description || `Nó ${id}`}
        </p>

        {(data.lastLatencyMs !== undefined || data.lastCostUsd !== undefined) && !isSkipped && (
          <div className="pt-1.5 border-t border-[#232C3F] flex items-center justify-between text-[10px] font-mono text-slate-400">
            <span>{data.lastLatencyMs}ms</span>
            <span className="text-emerald-300">
              ${(data.lastCostUsd || 0).toFixed(5)}
            </span>
          </div>
        )}
      </div>

      {/* Output Source Handles */}
      {data.kind === 'condition' ? (
        <>
          <div className="absolute right-2.5 top-[34%] -translate-y-1/2 pointer-events-none text-[9px] font-mono font-semibold text-emerald-400">
            T
          </div>
          <Handle
            id="true"
            type="source"
            position={Position.Right}
            style={{ top: '34%' }}
            className="!w-3 !h-3 !bg-[#161C29] !border-2 !border-emerald-400"
          />

          <div className="absolute right-2.5 top-[70%] -translate-y-1/2 pointer-events-none text-[9px] font-mono font-semibold text-rose-400">
            F
          </div>
          <Handle
            id="false"
            type="source"
            position={Position.Right}
            style={{ top: '70%' }}
            className="!w-3 !h-3 !bg-[#161C29] !border-2 !border-rose-400"
          />
        </>
      ) : (
        data.kind !== 'output' && (
          <Handle
            type="source"
            position={Position.Right}
            className="!w-3 !h-3 !bg-[#161C29] !border-2 !border-cyan-400"
          />
        )
      )}
    </div>
  );
}
