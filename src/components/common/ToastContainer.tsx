import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore, type ToastVariant } from '../../store/useToastStore';

interface VariantStyle {
  icon: typeof Info;
  iconClass: string;
  iconBgClass: string;
  borderClass: string;
  glowClass: string;
  barClass: string;
}

const VARIANT_STYLES: Record<ToastVariant, VariantStyle> = {
  info: {
    icon: Info,
    iconClass: 'text-cyan-400',
    iconBgClass: 'bg-indigo-500/15 border-indigo-500/30',
    borderClass: 'border-indigo-500/40',
    glowClass: 'shadow-[0_10px_28px_-8px_rgba(99,102,241,0.38)]',
    barClass: 'bg-gradient-to-r from-indigo-500 to-cyan-400',
  },
  success: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-400',
    iconBgClass: 'bg-emerald-500/15 border-emerald-500/30',
    borderClass: 'border-emerald-500/40',
    glowClass: 'shadow-[0_10px_28px_-8px_rgba(16,185,129,0.38)]',
    barClass: 'bg-emerald-400',
  },
  warning: {
    icon: AlertTriangle,
    iconClass: 'text-amber-400',
    iconBgClass: 'bg-amber-500/15 border-amber-500/30',
    borderClass: 'border-amber-500/40',
    glowClass: 'shadow-[0_10px_28px_-8px_rgba(245,158,11,0.38)]',
    barClass: 'bg-amber-400',
  },
  error: {
    icon: AlertCircle,
    iconClass: 'text-rose-400',
    iconBgClass: 'bg-rose-500/15 border-rose-500/30',
    borderClass: 'border-rose-500/45',
    glowClass: 'shadow-[0_10px_28px_-8px_rgba(244,63,94,0.4)]',
    barClass: 'bg-rose-400',
  },
};

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Notificações"
      aria-live="polite"
      className="fixed bottom-10 right-4 z-50 flex flex-col gap-2.5 w-[348px] max-w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((item) => {
        const style = VARIANT_STYLES[item.variant];
        const Icon = style.icon;

        return (
          <div
            key={item.id}
            role={item.variant === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto relative overflow-hidden rounded-xl bg-[#111620]/95 backdrop-blur-md border ${style.borderClass} ${style.glowClass} transition-all duration-200`}
          >
            <div className="flex items-start gap-3 px-3.5 py-3">
              <div
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${style.iconBgClass}`}
              >
                <Icon className={`h-4 w-4 ${style.iconClass}`} />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-100 leading-snug">
                  {item.title}
                </p>
                {item.description ? (
                  <p className="mt-0.5 text-[11px] text-slate-400 leading-relaxed break-words">
                    {item.description}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Fechar notificação"
                className="shrink-0 rounded-md p-1 text-slate-500 hover:bg-[#161C29] hover:text-slate-200 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className={`h-[2px] w-full opacity-75 ${style.barClass}`} />
          </div>
        );
      })}
    </div>
  );
}
