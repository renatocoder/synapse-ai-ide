import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  Hash,
  Maximize2,
  RotateCcw,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { VaultGraphNode, VaultNote } from '../../types/ide';
import { buildKnowledgeGraph } from '../../services/vaultEngine';

export interface FolderAccent {
  label: string;
  fill: string;
  stroke: string;
  dotClass: string;
  badgeClass: string;
}

const FOLDER_ACCENTS: Record<string, FolderAccent> = {
  conceitos: {
    label: 'Conceitos',
    fill: '#818CF8',
    stroke: '#6366F1',
    dotClass: 'bg-indigo-400',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
  },
  arquitetura: {
    label: 'Arquitetura',
    fill: '#22D3EE',
    stroke: '#06B6D4',
    dotClass: 'bg-cyan-400',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
  },
  daily: {
    label: 'Daily',
    fill: '#FBBF24',
    stroke: '#F59E0B',
    dotClass: 'bg-amber-400',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  regras: {
    label: 'Regras',
    fill: '#34D399',
    stroke: '#10B981',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  ia: {
    label: 'IA',
    fill: '#C084FC',
    stroke: '#A855F7',
    dotClass: 'bg-purple-400',
    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  },
};

export function getFolderAccent(folder: string): FolderAccent {
  const key = (folder || '').trim().toLowerCase().split('/')[0];
  if (FOLDER_ACCENTS[key]) return FOLDER_ACCENTS[key];
  return {
    label: folder || 'Geral',
    fill: '#94A3B8',
    stroke: '#64748B',
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/35',
  };
}

export interface KnowledgeGraphPanelProps {
  notes: VaultNote[];
  activeNoteId: string;
  showTagEdges: boolean;
  onToggleTagEdges?: () => void;
  onSelectNote: (noteId: string) => void;
  compact?: boolean;
  onExpandFullGraph?: () => void;
  className?: string;
}

interface ViewTransform {
  x: number;
  y: number;
  scale: number;
}

type DragMode =
  | {
      kind: 'pan';
      startClientX: number;
      startClientY: number;
      originX: number;
      originY: number;
    }
  | {
      kind: 'node';
      nodeId: string;
      startClientX: number;
      startClientY: number;
      originX: number;
      originY: number;
      moved: boolean;
    };

const VIEWBOX_W = 900;
const VIEWBOX_H = 600;
const MIN_SCALE = 0.45;
const MAX_SCALE = 2.6;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function truncateLabel(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}

export function KnowledgeGraphPanel({
  notes,
  activeNoteId,
  showTagEdges,
  onToggleTagEdges,
  onSelectNote,
  compact = false,
  onExpandFullGraph,
  className = '',
}: KnowledgeGraphPanelProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [transform, setTransform] = useState<ViewTransform>({ x: 0, y: 0, scale: 1 });
  const [nodePositions, setNodePositions] = useState<Record<string, { x: number; y: number }>>({});
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [graphSearch, setGraphSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<DragMode | null>(null);

  const graph = useMemo(
    () => buildKnowledgeGraph(notes, compact ? false : showTagEdges),
    [notes, compact, showTagEdges]
  );

  // Adjacency map for neighbor highlighting
  const adjacencyMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const node of graph.nodes) {
      map.set(node.id, new Set<string>());
    }
    for (const edge of graph.edges) {
      map.get(edge.source)?.add(edge.target);
      map.get(edge.target)?.add(edge.source);
    }
    return map;
  }, [graph]);

  // Compact local-graph data (active node centered + direct 1-hop neighbors)
  const localGraph = useMemo(() => {
    if (!compact) return null;
    const centerNode = graph.nodes.find((n) => n.id === activeNoteId);
    if (!centerNode) return { nodes: [] as Array<VaultGraphNode & { lx: number; ly: number }>, edges: [] as typeof graph.edges };

    const neighborIds = adjacencyMap.get(centerNode.id) || new Set<string>();
    const neighbors = graph.nodes.filter((n) => neighborIds.has(n.id));
    const localIdSet = new Set<string>([centerNode.id, ...neighbors.map((n) => n.id)]);

    const cx = 150;
    const cy = 92;
    const rx = 98;
    const ry = 56;

    const positioned: Array<VaultGraphNode & { lx: number; ly: number }> = [
      { ...centerNode, lx: cx, ly: cy },
    ];

    neighbors.forEach((neighbor, idx) => {
      const angle = -Math.PI / 2 + (idx / Math.max(1, neighbors.length)) * Math.PI * 2;
      positioned.push({
        ...neighbor,
        lx: Math.round(cx + Math.cos(angle) * rx),
        ly: Math.round(cy + Math.sin(angle) * ry),
      });
    });

    const localEdges = graph.edges.filter(
      (e) =>
        localIdSet.has(e.source) &&
        localIdSet.has(e.target) &&
        (e.source === centerNode.id || e.target === centerNode.id)
    );

    return { nodes: positioned, edges: localEdges };
  }, [compact, graph, activeNoteId, adjacencyMap]);

  // Resolved positions for full graph
  const resolvedNodes = useMemo(() => {
    return graph.nodes.map((node) => {
      const custom = nodePositions[node.id];
      return {
        ...node,
        px: custom ? custom.x : node.x,
        py: custom ? custom.y : node.y,
      };
    });
  }, [graph.nodes, nodePositions]);

  const nodeById = useMemo(() => {
    const map = new Map<string, (typeof resolvedNodes)[number]>();
    for (const node of resolvedNodes) {
      map.set(node.id, node);
    }
    return map;
  }, [resolvedNodes]);

  const searchNormalized = graphSearch.trim().toLowerCase();
  const matchedSearchIds = useMemo(() => {
    if (!searchNormalized) return null;
    const set = new Set<string>();
    for (const node of graph.nodes) {
      const hitTitle = node.title.toLowerCase().includes(searchNormalized);
      const hitFolder = node.folder.toLowerCase().includes(searchNormalized);
      const hitTag = node.tags.some((t) => t.toLowerCase().includes(searchNormalized));
      if (hitTitle || hitFolder || hitTag) {
        set.add(node.id);
      }
    }
    return set;
  }, [graph.nodes, searchNormalized]);

  const stats = useMemo(() => {
    const wikilinkCount = graph.edges.filter((e) => e.kind === 'wikilink').length;
    const tagEdgeCount = graph.edges.filter((e) => e.kind === 'tag').length;
    const orphanCount = graph.nodes.filter((n) => n.isOrphan).length;
    return {
      nodes: graph.nodes.length,
      wikilinks: wikilinkCount,
      tagEdges: tagEdgeCount,
      orphans: orphanCount,
    };
  }, [graph]);

  const getSvgUnitsPerPixel = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return 1;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return 1;
    // SVG uses preserveAspectRatio="xMidYMid meet"
    const pxPerUnit = Math.min(rect.width / VIEWBOX_W, rect.height / VIEWBOX_H);
    return pxPerUnit > 0 ? 1 / pxPerUnit : 1;
  }, []);

  const handleZoomBy = useCallback((factor: number) => {
    setTransform((prev) => {
      const nextScale = clamp(Number((prev.scale * factor).toFixed(3)), MIN_SCALE, MAX_SCALE);
      const ratio = nextScale / prev.scale;
      const cx = VIEWBOX_W / 2;
      const cy = VIEWBOX_H / 2;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  }, []);

  const handleResetView = useCallback(() => {
    setTransform({ x: 0, y: 0, scale: 1 });
    setNodePositions({});
    setGraphSearch('');
  }, []);

  const handleWheel = useCallback((e: ReactWheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    handleZoomBy(factor);
  }, [handleZoomBy]);

  const handleBackgroundPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      kind: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: transform.x,
      originY: transform.y,
    };
    setIsDragging(true);
  };

  const handleNodePointerDown = (
    e: ReactPointerEvent<SVGGElement>,
    node: (typeof resolvedNodes)[number]
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    dragRef.current = {
      kind: 'node',
      nodeId: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: node.px,
      originY: node.py,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    const dxClient = e.clientX - drag.startClientX;
    const dyClient = e.clientY - drag.startClientY;
    const unitsPerPx = getSvgUnitsPerPixel();

    if (drag.kind === 'pan') {
      setTransform((prev) => ({
        ...prev,
        x: drag.originX + dxClient * unitsPerPx,
        y: drag.originY + dyClient * unitsPerPx,
      }));
      return;
    }

    if (Math.hypot(dxClient, dyClient) > 4) {
      drag.moved = true;
    }

    if (drag.moved) {
      const dxGraph = (dxClient * unitsPerPx) / transform.scale;
      const dyGraph = (dyClient * unitsPerPx) / transform.scale;
      setNodePositions((prev) => ({
        ...prev,
        [drag.nodeId]: {
          x: Math.round(drag.originX + dxGraph),
          y: Math.round(drag.originY + dyGraph),
        },
      }));
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    if (svgRef.current?.hasPointerCapture(e.pointerId)) {
      svgRef.current.releasePointerCapture(e.pointerId);
    }

    if (drag.kind === 'node' && !drag.moved) {
      onSelectNote(drag.nodeId);
    }

    dragRef.current = null;
    setIsDragging(false);
  };

  // Compact Mini Local Graph (for Right Inspector)
  if (compact) {
    const nodesLocal = localGraph?.nodes || [];
    const edgesLocal = localGraph?.edges || [];
    const localById = new Map(nodesLocal.map((n) => [n.id, n]));

    return (
      <div
        className={`relative rounded-xl bg-[#0B0E14] border border-[#232C3F] overflow-hidden ${className}`}
      >
        {nodesLocal.length === 0 ? (
          <div className="h-36 flex items-center justify-center text-[11px] text-slate-500 px-3 text-center">
            Selecione uma nota para ver suas conexões locais.
          </div>
        ) : (
          <svg
            viewBox="0 0 300 185"
            className="w-full h-40 select-none block"
            role="img"
            aria-label="Mini grafo local da nota ativa"
          >
            <defs>
              <pattern
                id="vault-mini-dots"
                width="16"
                height="16"
                patternUnits="userSpaceOnUse"
              >
                <circle cx="1.5" cy="1.5" r="0.8" fill="#1E293B" />
              </pattern>
            </defs>
            <rect width="300" height="185" fill="url(#vault-mini-dots)" />

            {/* Local edges */}
            {edgesLocal.map((edge) => {
              const s = localById.get(edge.source);
              const t = localById.get(edge.target);
              if (!s || !t) return null;
              const isHoverEdge =
                hoveredNodeId !== null &&
                (edge.source === hoveredNodeId || edge.target === hoveredNodeId);
              return (
                <line
                  key={edge.id}
                  x1={s.lx}
                  y1={s.ly}
                  x2={t.lx}
                  y2={t.ly}
                  stroke={isHoverEdge ? '#22D3EE' : '#4F46E5'}
                  strokeOpacity={isHoverEdge ? 0.95 : 0.55}
                  strokeWidth={isHoverEdge ? 2 : 1.3}
                />
              );
            })}

            {/* Local nodes */}
            {nodesLocal.map((node) => {
              const isCenter = node.id === activeNoteId;
              const accent = getFolderAccent(node.folder);
              const isHovered = hoveredNodeId === node.id;
              const radius = isCenter ? 10 : 6.5;

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.lx}, ${node.ly})`}
                  onClick={() => onSelectNote(node.id)}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  className="cursor-pointer"
                >
                  {isCenter && (
                    <circle
                      r={radius + 5}
                      fill="none"
                      stroke={accent.fill}
                      strokeOpacity={0.45}
                      strokeWidth={1.5}
                      strokeDasharray="3 2"
                    />
                  )}
                  <circle
                    r={isHovered ? radius + 1.5 : radius}
                    fill={accent.fill}
                    stroke={isCenter || isHovered ? '#F8FAFC' : '#0B0E14'}
                    strokeWidth={isCenter ? 2 : 1.4}
                  />
                  <text
                    y={radius + 12}
                    textAnchor="middle"
                    className="pointer-events-none"
                    fill={isCenter || isHovered ? '#F1F5F9' : '#94A3B8'}
                    fontSize={isCenter ? 9.5 : 8.5}
                    fontWeight={isCenter ? 600 : 500}
                  >
                    {truncateLabel(node.title, isCenter ? 22 : 16)}
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {onExpandFullGraph && (
          <button
            type="button"
            onClick={onExpandFullGraph}
            title="Abrir Grafo de Conhecimento completo"
            className="absolute top-2 right-2 p-1.5 rounded-lg bg-[#161C29]/90 hover:bg-indigo-600/30 border border-[#232C3F] hover:border-indigo-500/50 text-slate-300 hover:text-white transition-colors"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
        )}

        {nodesLocal.length === 1 && (
          <div className="absolute bottom-1.5 left-2 right-2 text-center text-[10px] text-slate-500 pointer-events-none">
            Sem conexões diretas — adicione [[wikilinks]]
          </div>
        )}
      </div>
    );
  }

  // Full Interactive Knowledge Graph View
  const activeHoveredNeighbors = hoveredNodeId
    ? adjacencyMap.get(hoveredNodeId) || new Set<string>()
    : null;

  return (
    <div
      className={`relative w-full h-full bg-[#0B0E14] overflow-hidden flex flex-col ${className}`}
    >
      {/* Floating Graph Toolbar */}
      <div className="px-4 py-2.5 bg-[#111620]/95 border-b border-[#232C3F] flex items-center justify-between gap-3 flex-wrap z-10">
        <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={graphSearch}
              onChange={(e) => setGraphSearch(e.target.value)}
              placeholder="Filtrar nós, pastas ou #tags no grafo..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] focus:border-indigo-500/60 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            {graphSearch && (
              <button
                type="button"
                onClick={() => setGraphSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                aria-label="Limpar filtro do grafo"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onToggleTagEdges && (
            <button
              type="button"
              onClick={onToggleTagEdges}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                showTagEdges
                  ? 'bg-purple-500/20 border-purple-500/50 text-purple-200'
                  : 'bg-[#161C29] border-[#232C3F] text-slate-400 hover:text-slate-200'
              }`}
              title="Exibir arestas tracejadas entre notas que compartilham #tags"
            >
              <Hash className="w-3.5 h-3.5" />
              <span>Arestas #tag</span>
            </button>
          )}

          <div className="flex items-center rounded-lg bg-[#161C29] border border-[#232C3F] overflow-hidden">
            <button
              type="button"
              onClick={() => handleZoomBy(0.85)}
              title="Reduzir zoom"
              className="p-1.5 text-slate-400 hover:text-white hover:bg-[#1E2738] transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono text-slate-300 border-x border-[#232C3F]">
              {Math.round(transform.scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => handleZoomBy(1.18)}
              title="Aumentar zoom"
              className="p-1.5 text-slate-400 hover:text-white hover:bg-[#1E2738] transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetView}
            className="px-2.5 py-1.5 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Resetar Vista</span>
          </button>
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div className="relative flex-1 min-h-0">
        {resolvedNodes.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500">
            Crie notas com [[wikilinks]] para visualizar o Grafo de Conhecimento.
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
            preserveAspectRatio="xMidYMid meet"
            onWheel={handleWheel}
            onPointerDown={handleBackgroundPointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`w-full h-full block select-none ${
              isDragging ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            role="img"
            aria-label="Grafo de Conhecimento Obsidian do Synapse AI IDE"
          >
            <defs>
              <pattern
                id="vault-graph-grid"
                width="28"
                height="28"
                patternUnits="userSpaceOnUse"
              >
                <circle cx="2" cy="2" r="1" fill="#1C2436" />
              </pattern>

              <filter id="vault-node-glow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="4.5" result="coloredBlur" />
                <feMerge>
                  <feMergeNode in="coloredBlur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <marker
                id="vault-arrow-default"
                viewBox="0 0 10 10"
                refX="18"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#475569" />
              </marker>

              <marker
                id="vault-arrow-active"
                viewBox="0 0 10 10"
                refX="18"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#22D3EE" />
              </marker>
            </defs>

            <rect width={VIEWBOX_W} height={VIEWBOX_H} fill="url(#vault-graph-grid)" />

            <g
              transform={`translate(${transform.x}, ${transform.y}) scale(${transform.scale})`}
            >
              {/* Edges */}
              {graph.edges.map((edge) => {
                const source = nodeById.get(edge.source);
                const target = nodeById.get(edge.target);
                if (!source || !target) return null;

                const isHoverConnected =
                  hoveredNodeId !== null &&
                  (edge.source === hoveredNodeId || edge.target === hoveredNodeId);
                const isSearchConnected =
                  matchedSearchIds !== null &&
                  (matchedSearchIds.has(edge.source) || matchedSearchIds.has(edge.target));

                let opacity = edge.kind === 'wikilink' ? 0.52 : 0.35;
                if (hoveredNodeId !== null) {
                  opacity = isHoverConnected ? 0.95 : 0.08;
                } else if (matchedSearchIds !== null) {
                  opacity = isSearchConnected ? 0.72 : 0.1;
                }

                const isTag = edge.kind === 'tag';
                const strokeColor = isHoverConnected
                  ? isTag
                    ? '#C084FC'
                    : '#22D3EE'
                  : isTag
                  ? '#A855F7'
                  : '#6366F1';

                return (
                  <line
                    key={edge.id}
                    x1={source.px}
                    y1={source.py}
                    x2={target.px}
                    y2={target.py}
                    stroke={strokeColor}
                    strokeOpacity={opacity}
                    strokeWidth={isHoverConnected ? 2.4 : isTag ? 1.2 : 1.6}
                    strokeDasharray={isTag ? '5 4' : undefined}
                    markerEnd={
                      isTag
                        ? undefined
                        : isHoverConnected
                        ? 'url(#vault-arrow-active)'
                        : 'url(#vault-arrow-default)'
                    }
                  />
                );
              })}

              {/* Nodes */}
              {resolvedNodes.map((node) => {
                const accent = getFolderAccent(node.folder);
                const isActive = node.id === activeNoteId;
                const isHovered = node.id === hoveredNodeId;
                const isNeighbor =
                  activeHoveredNeighbors !== null && activeHoveredNeighbors.has(node.id);
                const isSearchMatch =
                  matchedSearchIds !== null && matchedSearchIds.has(node.id);

                let opacity = 1;
                if (hoveredNodeId !== null) {
                  opacity = isHovered || isNeighbor ? 1 : 0.18;
                } else if (matchedSearchIds !== null) {
                  opacity = isSearchMatch ? 1 : 0.2;
                }

                const baseRadius = Math.min(22, 8.5 + node.degree * 2.2);
                const radius = isHovered ? baseRadius + 2.5 : baseRadius;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.px}, ${node.py})`}
                    opacity={opacity}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    className="cursor-pointer"
                  >
                    {/* Glowing active halo */}
                    {isActive && (
                      <>
                        <circle
                          r={radius + 9}
                          fill={accent.fill}
                          fillOpacity={0.14}
                          filter="url(#vault-node-glow)"
                        />
                        <circle
                          r={radius + 5.5}
                          fill="none"
                          stroke="#22D3EE"
                          strokeWidth={1.8}
                          strokeOpacity={0.85}
                          strokeDasharray="4 3"
                        />
                      </>
                    )}

                    {/* Search highlight ring */}
                    {isSearchMatch && !isActive && (
                      <circle
                        r={radius + 5}
                        fill="none"
                        stroke="#FBBF24"
                        strokeWidth={1.6}
                        strokeOpacity={0.8}
                      />
                    )}

                    {/* Main node circle */}
                    <circle
                      r={radius}
                      fill={accent.fill}
                      fillOpacity={node.isOrphan ? 0.55 : 0.92}
                      stroke={isHovered || isActive ? '#F8FAFC' : accent.stroke}
                      strokeWidth={isActive || isHovered ? 2.2 : 1.5}
                      filter={isActive || isHovered ? 'url(#vault-node-glow)' : undefined}
                    />

                    {/* Degree indicator for well-connected hubs */}
                    {node.degree > 0 && radius >= 12 && (
                      <text
                        y={3.5}
                        textAnchor="middle"
                        className="pointer-events-none font-mono"
                        fill="#0B0E14"
                        fontSize={9}
                        fontWeight={700}
                      >
                        {node.degree}
                      </text>
                    )}

                    {/* Node title label */}
                    <text
                      y={radius + 15}
                      textAnchor="middle"
                      className="pointer-events-none"
                      fill={isActive || isHovered || isNeighbor ? '#F8FAFC' : '#CBD5E1'}
                      fontSize={isActive || isHovered ? 12 : 10.5}
                      fontWeight={isActive || isHovered ? 600 : 500}
                    >
                      {truncateLabel(node.title, 26)}
                    </text>

                    {/* Folder micro-label on hover */}
                    {isHovered && (
                      <text
                        y={radius + 27}
                        textAnchor="middle"
                        className="pointer-events-none font-mono"
                        fill={accent.fill}
                        fontSize={9}
                      >
                        {node.folder} · {node.degree}{' '}
                        {node.degree === 1 ? 'conexão' : 'conexões'}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {/* Bottom-left Folder Legend */}
        <div className="absolute bottom-3 left-3 px-3 py-2 rounded-xl bg-[#111620]/90 border border-[#232C3F] backdrop-blur-sm flex items-center gap-3 flex-wrap text-[11px] text-slate-300 pointer-events-none">
          {(['arquitetura', 'conceitos', 'ia', 'regras', 'daily'] as const).map((folder) => {
            const meta = FOLDER_ACCENTS[folder];
            return (
              <span key={folder} className="inline-flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${meta.dotClass}`} />
                <span>{meta.label}</span>
              </span>
            );
          })}
        </div>

        {/* Bottom-right Graph Metrics */}
        <div className="absolute bottom-3 right-3 px-3 py-1.5 rounded-xl bg-[#111620]/90 border border-[#232C3F] backdrop-blur-sm text-[11px] font-mono text-slate-400 flex items-center gap-2.5 pointer-events-none">
          <span className="text-slate-200">{stats.nodes} nós</span>
          <span>·</span>
          <span className="text-indigo-300">{stats.wikilinks} wikilinks</span>
          {showTagEdges && (
            <>
              <span>·</span>
              <span className="text-purple-300">{stats.tagEdges} tags</span>
            </>
          )}
          {stats.orphans > 0 && (
            <>
              <span>·</span>
              <span className="text-amber-300">{stats.orphans} órfãs</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
