import { create } from 'zustand';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface Toast {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  durationMs: number;
  createdAt: number;
}

export interface AddToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
  /** Tempo até o auto-dismiss em ms. Use 0 para manter o toast fixo. Padrão: 3500. */
  durationMs?: number;
}

interface ToastState {
  toasts: Toast[];
  addToast: (input: AddToastInput) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

export const TOAST_DEFAULT_DURATION_MS = 3500;
export const TOAST_MAX_VISIBLE = 4;

const timers = new Map<string, ReturnType<typeof setTimeout>>();

function clearTimer(id: string) {
  const handle = timers.get(id);
  if (handle !== undefined) {
    clearTimeout(handle);
    timers.delete(id);
  }
}

let counter = 0;
function nextId(): string {
  counter += 1;
  return `toast-${Date.now().toString(36)}-${counter}`;
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],

  addToast: ({ title, description, variant = 'info', durationMs = TOAST_DEFAULT_DURATION_MS }) => {
    const id = nextId();
    const toast: Toast = { id, title, description, variant, durationMs, createdAt: Date.now() };

    const next = [...get().toasts, toast];
    // Mantém no máximo TOAST_MAX_VISIBLE toasts, descartando os mais antigos.
    const overflow = next.length - TOAST_MAX_VISIBLE;
    if (overflow > 0) {
      next.slice(0, overflow).forEach((t) => clearTimer(t.id));
    }
    set({ toasts: overflow > 0 ? next.slice(overflow) : next });

    if (durationMs > 0) {
      timers.set(
        id,
        setTimeout(() => get().dismissToast(id), durationMs)
      );
    }
    return id;
  },

  dismissToast: (id) => {
    clearTimer(id);
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  clearToasts: () => {
    timers.forEach((handle) => clearTimeout(handle));
    timers.clear();
    set({ toasts: [] });
  },
}));

/** Atalho imperativo para disparar toasts fora de componentes React (stores, services). */
export const toast = (input: AddToastInput): string => useToastStore.getState().addToast(input);
