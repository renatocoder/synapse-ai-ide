import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface FormattedContentProps {
  content: string;
}

export function FormattedContent({ content }: FormattedContentProps) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const parts = content.split(/(```[\s\S]*?```)/g);

  const handleCopy = (code: string, idx: number) => {
    void navigator.clipboard?.writeText(code);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1400);
  };

  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-slate-200 break-words">
      {parts.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const lines = part.slice(3, -3).split('\n');
          const lang = lines[0]?.trim() || 'text';
          const code = (lines.length > 1 ? lines.slice(1) : lines).join('\n');
          return (
            <div
              key={idx}
              className="rounded-xl bg-[#0B0E14] border border-[#232C3F] overflow-hidden my-1.5"
            >
              <div className="px-3 py-1 bg-[#141A26] border-b border-[#232C3F] flex items-center justify-between text-[10px] font-mono text-slate-400">
                <span>{lang}</span>
                <button
                  type="button"
                  onClick={() => handleCopy(code, idx)}
                  className="flex items-center gap-1 hover:text-slate-200 transition-colors"
                >
                  {copiedIdx === idx ? (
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
              <pre className="p-3 text-xs font-mono text-slate-200 overflow-x-auto">
                <code>{code}</code>
              </pre>
            </div>
          );
        }

        // Render lightweight markdown lines
        return (
          <div key={idx} className="space-y-1 whitespace-pre-wrap">
            {part.split('\n').map((line, lineIdx) => {
              if (line.startsWith('### ')) {
                return (
                  <div
                    key={lineIdx}
                    className="text-xs font-semibold uppercase tracking-wide text-cyan-300 pt-1"
                  >
                    {line.slice(4)}
                  </div>
                );
              }
              return <div key={lineIdx}>{renderInline(line)}</div>;
            })}
          </div>
        );
      })}
    </div>
  );
}

function renderInline(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#232C3F] text-cyan-300 font-mono text-[11px]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{tok}</span>;
  });
}
