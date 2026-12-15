import { create } from "zustand";

export type ToastKind = "info" | "success" | "error";

export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastStore {
  items: Toast[];
  push: (message: string, kind?: ToastKind) => void;
  dismiss: (id: number) => void;
}

let counter = 0;

export const useToasts = create<ToastStore>((set, get) => ({
  items: [],
  push: (message, kind = "info") => {
    counter += 1;
    const id = counter;
    set({ items: [...get().items, { id, message, kind }] });
    window.setTimeout(() => get().dismiss(id), 4500);
  },
  dismiss: (id) => set({ items: get().items.filter((item) => item.id !== id) }),
}));
