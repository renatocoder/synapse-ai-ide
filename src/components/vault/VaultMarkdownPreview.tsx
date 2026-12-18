import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Flame,
  Info,
  Lightbulb,
  Link2,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { VaultNote } from '../../types/ide';
import { normalizeNoteTitle } from '../../services/vaultEngine';

export interface VaultMarkdownPreviewProps {
  content: string;
  existingNotes: VaultNote[];
  onWikilinkClick: (targetTitle: string) => void;
  onTagClick?: (tag: string) => void;
  onToggleChecklistLine?: (lineIndex: number) => void;
  className?: string;
}

type CalloutKind = 'NOTE' | 'TIP' | 'WARNING' | 'IMPORTANT' | 'CAUTION';

type MarkdownBlock =
  | { type: 'heading'; level: number; text: string; key: string }
  | { type: 'code'; lang: string; code: string; key: string }
  | {
      type: 'callout';
      kind: CalloutKind;
      title: string;
      lines: string[];
      key: string;
    }
  | { type: 'blockquote'; lines: string[]; key: string }
  | {
      type: 'checklist';
      items: Array<{ checked: boolean; text: string; lineIndex: number }>;
      key: string;
    }
  | { type: 'ul'; items: string[]; key: string }
  | { type: 'ol'; items: string[]; key: string }
  | { type: 'hr'; key: string }
  | { type: 'paragraph'; lines: string[]; key: string };

const CALLOUT_STYLES: Record<
  CalloutKind,
  {
    label: string;
    container: string;
    title: string;
    icon: typeof Info;
  }
> = {
  NOTE: {
    label: 'Nota',
    container: 'bg-indigo-500/10 border-indigo-500/35 text-slate-200',
    title: 'text-indigo-300',
    icon: Info,
  },
  TIP: {
    label: 'Dica',
    container: 'bg-emerald-500/10 border-emerald-500/35 text-slate-200',
    title: 'text-emerald-300',
    icon: Lightbulb,
  },
  IMPORTANT: {
    label: 'Importante',
    container: 'bg-purple-500/10 border-purple-500/35 text-slate-200',
    title: 'text-purple-300',
    icon: Sparkles,
  },
  WARNING: {
    label: 'Aviso',
    container: 'bg-amber-500/10 border-amber-500/35 text-slate-200',
    title: 'text-amber-300',
    icon: AlertTriangle,
  },
  CAUTION: {
    label: 'Cuidado',
    container: 'bg-rose-500/10 border-rose-500/35 text-slate-200',
    title: 'text-rose-300',
    icon: Flame,
  },
};

function parseBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^(```|~~~)(.*)$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2].trim() || 'text';
      const startIdx = i;
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith(fence)) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({
        type: 'code',
        lang,
        code: codeLines.join('\n'),
        key: `code-${startIdx}`,
      });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr', key: `hr-${i}` });
      i += 1;
      continue;
    }

    // ATX Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
        key: `h-${i}`,
      });
      i += 1;
      continue;
    }

    // Callout or Blockquote
    if (trimmed.startsWith('>')) {
      const startIdx = i;
      const calloutMatch = trimmed.match(
        /^>\s*\[!(NOTE|TIP|WARNING|IMPORTANT|CAUTION)\]\s*(.*)$/i
      );

      if (calloutMatch) {
        const kind = calloutMatch[1].toUpperCase() as CalloutKind;
        const inlineRest = calloutMatch[2].trim();
        const bodyLines: string[] = [];
        i += 1;
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          bodyLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i += 1;
        }

        // If single-line callout (`> [!NOTE] Texto aqui`), display inline text as callout body
        const hasExtraLines = bodyLines.some((l) => l.trim().length > 0);
        const title = hasExtraLines
          ? inlineRest || CALLOUT_STYLES[kind].label
          : CALLOUT_STYLES[kind].label;
        const finalLines = hasExtraLines
          ? bodyLines
          : inlineRest
          ? [inlineRest]
          : [];

        blocks.push({
          type: 'callout',
          kind,
          title,
          lines: finalLines,
          key: `callout-${startIdx}`,
        });
        continue;
      }

      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        lines: quoteLines,
        key: `quote-${startIdx}`,
      });
      continue;
    }

    // Checklist (`- [ ]` or `- [x]`)
    const checklistMatch = rawLine.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/);
    if (checklistMatch) {
      const startIdx = i;
      const items: Array<{ checked: boolean; text: string; lineIndex: number }> = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/);
        if (!m) break;
        items.push({
          checked: m[1].toLowerCase() === 'x',
          text: m[2],
          lineIndex: i,
        });
        i += 1;
      }
      blocks.push({
        type: 'checklist',
        items,
        key: `check-${startIdx}`,
      });
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(rawLine)) {
      const startIdx = i;
      const items: string[] = [];
      while (i < lines.length) {
        if (/^\s*[-*]\s+\[[ xX]\]/.test(lines[i])) break;
        const m = lines[i].match(/^\s*[-*•]\s+(.*)$/);
        if (!m) break;
        items.push(m[1]);
        i += 1;
      }
      blocks.push({
        type: 'ul',
        items,
        key: `ul-${startIdx}`,
      });
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(rawLine)) {
      const startIdx = i;
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*\d+\.\s+(.*)$/);
        if (!m) break;
        items.push(m[1]);
        i += 1;
      }
      blocks.push({
        type: 'ol',
        items,
        key: `ol-${startIdx}`,
      });
      continue;
    }

    // Paragraph (coalesce consecutive plain lines)
    const startIdx = i;
    const paraLines: string[] = [];
    while (i < lines.length) {
      const curr = lines[i];
      const currTrim = curr.trim();
      if (
        !currTrim ||
        /^(```|~~~)/.test(currTrim) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(currTrim) ||
        /^#{1,4}\s+/.test(currTrim) ||
        currTrim.startsWith('>') ||
        /^\s*[-*]\s+\[[ xX]\]/.test(curr) ||
        /^\s*[-*•]\s+/.test(curr) ||
        /^\s*\d+\.\s+/.test(curr)
      ) {
        break;
      }
      paraLines.push(curr);
      i += 1;
    }
    blocks.push({
      type: 'paragraph',
      lines: paraLines,
      key: `p-${startIdx}`,
    });
  }

  return blocks;
}

interface InlineRenderContext {
  existingSet: Set<string>;
  onWikilinkClick: (target: string) => void;
  onTagClick?: (tag: string) => void;
}

function renderInlineTokens(text: string, ctx: InlineRenderContext, keyPrefix: string): ReactNode[] {
  // Priority order: inline code, wikilinks, markdown links, bold+italic, bold, italic, strike, tags
  const pattern =
    /(`[^`\n]+`|\[\[[^\]\n]+\]\]|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|\*[^*\n]+\*|~~[^~\n]+~~|(?:^|[\s(\[{,;])#[A-Za-z0-9\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F_/-]*)/g;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let tokenIdx = 0;

  let match: RegExpExecArray | null = pattern.exec(text);
  while (match !== null) {
    const raw = match[0];
    const matchStart = match.index;

    if (matchStart > lastIndex) {
      nodes.push(text.slice(lastIndex, matchStart));
    }

    const k = `${keyPrefix}-${tokenIdx}`;
    tokenIdx += 1;

    if (raw.startsWith('`') && raw.endsWith('`')) {
      nodes.push(
        <code
          key={k}
          className="px-1.5 py-0.5 rounded-md bg-[#0B0E14] border border-[#232C3F] text-cyan-300 font-mono text-[11.5px]"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('[[') && raw.endsWith(']]')) {
      const inner = raw.slice(2, -2);
      const [beforeAlias, alias] = inner.split('|');
      const [rawTarget, heading] = (beforeAlias || '').split('#');
      const target = (rawTarget || '').trim();
      const displayLabel = (alias || (heading ? `${target} › ${heading}` : target)).trim();
      const exists = ctx.existingSet.has(normalizeNoteTitle(target));

      nodes.push(
        <button
          key={k}
          type="button"
          onClick={() => ctx.onWikilinkClick(target)}
          title={
            exists
              ? `Abrir nota "${target}"`
              : `Nota ainda não existe — clique para criar "${target}"`
          }
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md text-[12px] font-medium align-baseline transition-all cursor-pointer ${
            exists
              ? 'bg-indigo-500/15 text-cyan-300 border border-indigo-500/35 hover:bg-indigo-500/25 hover:border-cyan-400/60 hover:text-cyan-200'
              : 'bg-amber-500/10 text-amber-300 border border-dashed border-amber-500/50 hover:bg-amber-500/20 hover:text-amber-200'
          }`}
        >
          {exists ? (
            <Link2 className="w-3 h-3 shrink-0 opacity-80" />
          ) : (
            <Plus className="w-3 h-3 shrink-0 opacity-85" />
          )}
          <span>{displayLabel || target}</span>
        </button>
      );
    } else if (raw.startsWith('[') && raw.includes('](') && raw.endsWith(')')) {
      const splitIdx = raw.indexOf('](');
      const label = raw.slice(1, splitIdx);
      const href = raw.slice(splitIdx + 2, -1);
      nodes.push(
        <a
          key={k}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-400 underline decoration-cyan-500/40 hover:text-cyan-300 hover:decoration-cyan-300 transition-colors"
        >
          {label}
        </a>
      );
    } else if (raw.startsWith('***') && raw.endsWith('***')) {
      nodes.push(
        <strong key={k} className="font-semibold italic text-white">
          {renderInlineTokens(raw.slice(3, -3), ctx, `${k}-bi`)}
        </strong>
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      nodes.push(
        <strong key={k} className="font-semibold text-white">
          {renderInlineTokens(raw.slice(2, -2), ctx, `${k}-b`)}
        </strong>
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      nodes.push(
        <em key={k} className="italic text-slate-200">
          {renderInlineTokens(raw.slice(1, -1), ctx, `${k}-i`)}
        </em>
      );
    } else if (raw.startsWith('~~') && raw.endsWith('~~')) {
      nodes.push(
        <del key={k} className="line-through text-slate-500">
          {raw.slice(2, -2)}
        </del>
      );
    } else {
      // Tag token (may have leading separator character)
      const hashIdx = raw.indexOf('#');
      const leading = hashIdx > 0 ? raw.slice(0, hashIdx) : '';
      const rawTag = raw.slice(hashIdx + 1).replace(/[/-]+$/, '');
      const lowerTag = rawTag.toLowerCase();
      const isHexColor = /^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(lowerTag);
      const hasLetter = /[a-z\u00C0-\u024F]/i.test(lowerTag);

      if (leading) nodes.push(leading);

      if (!rawTag || isHexColor || !hasLetter) {
        nodes.push(`#${rawTag}`);
      } else {
        nodes.push(
          <button
            key={k}
            type="button"
            onClick={() => ctx.onTagClick?.(lowerTag)}
            title={`Filtrar Vault por #${lowerTag}`}
            className="inline-flex items-center px-2 py-0.5 mx-0.5 rounded-full text-[11px] font-medium bg-purple-500/15 text-purple-300 border border-purple-500/35 hover:bg-purple-500/25 hover:text-purple-100 transition-colors cursor-pointer"
          >
            #{lowerTag}
          </button>
        );
      }
    }

    lastIndex = matchStart + raw.length;
    match = pattern.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function VaultMarkdownPreview({
  content,
  existingNotes,
  onWikilinkClick,
  onTagClick,
  onToggleChecklistLine,
  className = '',
}: VaultMarkdownPreviewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const existingSet = useMemo(() => {
    const set = new Set<string>();
    for (const note of existingNotes) {
      const byTitle = normalizeNoteTitle(note.title);
      if (byTitle) set.add(byTitle);
      const baseName = note.path.split(/[\\/]/).pop() || note.path;
      const byFile = normalizeNoteTitle(baseName);
      if (byFile) set.add(byFile);
      const byPath = normalizeNoteTitle(note.path.replace(/\\/g, '/'));
      if (byPath) set.add(byPath);
    }
    return set;
  }, [existingNotes]);

  const blocks = useMemo(() => parseBlocks(content), [content]);

  const inlineCtx: InlineRenderContext = useMemo(
    () => ({
      existingSet,
      onWikilinkClick,
      onTagClick,
    }),
    [existingSet, onWikilinkClick, onTagClick]
  );

  const handleCopyCode = (code: string, key: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1500);
  };

  if (!content.trim()) {
    return (
      <div className={`text-xs text-slate-500 italic py-6 ${className}`}>
        Esta nota está vazia. Comece a digitar Markdown, <code className="text-cyan-300">[[wikilinks]]</code> ou <code className="text-purple-300">#tags</code>.
      </div>
    );
  }

  return (
    <div className={`space-y-3.5 text-[13.5px] leading-relaxed text-slate-200 break-words ${className}`}>
      {blocks.map((block) => {
        switch (block.type) {
          case 'heading': {
            if (block.level === 1) {
              return (
                <h1
                  key={block.key}
                  className="text-xl font-bold tracking-tight text-slate-50 pb-2 border-b border-[#232C3F]"
                >
                  {renderInlineTokens(block.text, inlineCtx, block.key)}
                </h1>
              );
            }
            if (block.level === 2) {
              return (
                <h2
                  key={block.key}
                  className="text-base font-semibold text-indigo-200 pt-2 pb-1 border-b border-[#232C3F]/70"
                >
                  {renderInlineTokens(block.text, inlineCtx, block.key)}
                </h2>
              );
            }
            if (block.level === 3) {
              return (
                <h3
                  key={block.key}
                  className="text-sm font-semibold text-cyan-300 pt-1"
                >
                  {renderInlineTokens(block.text, inlineCtx, block.key)}
                </h3>
              );
            }
            return (
              <h4
                key={block.key}
                className="text-xs font-semibold uppercase tracking-wider text-slate-300 pt-1"
              >
                {renderInlineTokens(block.text, inlineCtx, block.key)}
              </h4>
            );
          }

          case 'code': {
            const isCopied = copiedKey === block.key;
            return (
              <div
                key={block.key}
                className="rounded-xl bg-[#0B0E14] border border-[#232C3F] overflow-hidden shadow-sm"
              >
                <div className="px-3 py-1.5 bg-[#141A26] border-b border-[#232C3F] flex items-center justify-between text-[10.5px] font-mono text-slate-400">
                  <span className="uppercase tracking-wider text-slate-400">{block.lang}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(block.code, block.key)}
                    className="flex items-center gap-1 text-slate-400 hover:text-slate-100 transition-colors"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-300">Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3.5 text-xs font-mono text-slate-200 overflow-x-auto leading-relaxed">
                  <code>{block.code}</code>
                </pre>
              </div>
            );
          }

          case 'callout': {
            const meta = CALLOUT_STYLES[block.kind];
            const Icon = meta.icon;
            return (
              <div
                key={block.key}
                className={`rounded-xl border px-3.5 py-3 space-y-1.5 ${meta.container}`}
              >
                <div className={`flex items-center gap-1.5 text-xs font-semibold ${meta.title}`}>
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{renderInlineTokens(block.title, inlineCtx, `${block.key}-t`)}</span>
                </div>
                {block.lines.length > 0 && (
                  <div className="text-[13px] text-slate-200/95 space-y-1 pl-5">
                    {block.lines.map((line, idx) => (
                      <p key={`${block.key}-l-${idx}`}>
                        {renderInlineTokens(line, inlineCtx, `${block.key}-l-${idx}`)}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          case 'blockquote':
            return (
              <blockquote
                key={block.key}
                className="border-l-2 border-indigo-500/60 bg-[#111620]/70 rounded-r-lg pl-3.5 pr-3 py-2 text-slate-300 italic space-y-1"
              >
                {block.lines.map((line, idx) => (
                  <p key={`${block.key}-q-${idx}`}>
                    {renderInlineTokens(line, inlineCtx, `${block.key}-q-${idx}`)}
                  </p>
                ))}
              </blockquote>
            );

          case 'checklist':
            return (
              <ul key={block.key} className="space-y-1.5">
                {block.items.map((item) => (
                  <li
                    key={`${block.key}-${item.lineIndex}`}
                    className="flex items-start gap-2.5 group"
                  >
                    <button
                      type="button"
                      disabled={!onToggleChecklistLine}
                      onClick={() => onToggleChecklistLine?.(item.lineIndex)}
                      aria-label={
                        item.checked ? 'Desmarcar item do checklist' : 'Marcar item do checklist'
                      }
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0 ${
                        item.checked
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                          : 'bg-[#0B0E14] border-[#33415C] hover:border-indigo-400 text-transparent'
                      } ${onToggleChecklistLine ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <span
                      className={
                        item.checked
                          ? 'line-through text-slate-500'
                          : 'text-slate-200'
                      }
                    >
                      {renderInlineTokens(
                        item.text,
                        inlineCtx,
                        `${block.key}-${item.lineIndex}`
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            );

          case 'ul':
            return (
              <ul key={block.key} className="space-y-1.5 pl-4 list-disc marker:text-indigo-400/80">
                {block.items.map((item, idx) => (
                  <li key={`${block.key}-${idx}`} className="pl-1">
                    {renderInlineTokens(item, inlineCtx, `${block.key}-${idx}`)}
                  </li>
                ))}
              </ul>
            );

          case 'ol':
            return (
              <ol
                key={block.key}
                className="space-y-1.5 pl-5 list-decimal marker:text-cyan-400/80 marker:font-mono marker:text-xs"
              >
                {block.items.map((item, idx) => (
                  <li key={`${block.key}-${idx}`} className="pl-1">
                    {renderInlineTokens(item, inlineCtx, `${block.key}-${idx}`)}
                  </li>
                ))}
              </ol>
            );

          case 'hr':
            return <hr key={block.key} className="border-t border-[#232C3F] my-3" />;

          case 'paragraph':
            return (
              <p key={block.key} className="text-slate-200/95 leading-relaxed">
                {block.lines.map((line, idx) => (
                  <span key={`${block.key}-pl-${idx}`}>
                    {idx > 0 && <br />}
                    {renderInlineTokens(line, inlineCtx, `${block.key}-pl-${idx}`)}
                  </span>
                ))}
              </p>
            );

          default:
            return null;
        }
      })}
    </div>
  );
}
