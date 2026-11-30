import { create } from "zustand";

export type LogLevel = "info" | "success" | "error";

export interface LogEntry {
  id: number;
  time: string;
  level: LogLevel;
  scope: string;
  message: string;
}

interface LogState {
  entries: LogEntry[];
  panelOpen: boolean;
  add: (level: LogLevel, scope: string, message: string) => void;
  clear: () => void;
  togglePanel: (open?: boolean) => void;
}

let seq = 0;

const nowText = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

export const useLogStore = create<LogState>((set) => ({
  entries: [],
  panelOpen: false,
  add: (level, scope, message) =>
    set((state) => ({
      entries: [
        { id: (seq += 1), time: nowText(), level, scope, message },
        ...state.entries,
      ].slice(0, 500),
    })),
  clear: () => set({ entries: [] }),
  togglePanel: (open) =>
    set((state) => ({ panelOpen: open === undefined ? !state.panelOpen : open })),
}));

/** 便捷调用：非 React 环境也能写日志 */
export const logEvent = (level: LogLevel, scope: string, message: string) =>
  useLogStore.getState().add(level, scope, message);
