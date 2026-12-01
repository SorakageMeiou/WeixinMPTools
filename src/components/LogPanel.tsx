import React from "react";
import { ScrollText, Trash2, X } from "lucide-react";
import { useLogStore } from "../stores/useLogStore";
import { useT } from "../i18n";

const LEVEL_STYLE: Record<string, string> = {
  info: "text-slate-500 dark:text-zinc-400",
  success: "text-emerald-600 dark:text-emerald-400",
  error: "text-red-500",
};

export const LogPanel: React.FC = () => {
  const t = useT();
  const { entries, panelOpen, clear, togglePanel } = useLogStore();
  if (!panelOpen) return null;

  return (
    <div className="w-[22rem] shrink-0 border-l border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-zinc-800">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <ScrollText className="w-4 h-4 text-emerald-600" /> {t("操作日志", "Activity log")}
          <span className="text-[11px] font-normal text-slate-400">({entries.length})</span>
        </h3>
        <div className="flex items-center gap-1">
          <button
            onClick={clear}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500"
            title={t("清空日志", "Clear log")}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => togglePanel(false)}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500"
            title={t("关闭", "Close")}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-1.5 font-mono text-[11px]">
        {entries.length === 0 ? (
          <p className="text-slate-400">{t("暂无操作记录", "No activity yet")}</p>
        ) : (
          entries.map((e) => (
            <div key={e.id} className="leading-relaxed break-all">
              <span className="text-slate-400">{e.time}</span>{" "}
              <span className="text-slate-400">[{e.scope}]</span>{" "}
              <span className={LEVEL_STYLE[e.level] ?? ""}>{e.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
