import React from "react";
import { ScrollText, Keyboard, RefreshCw, Circle } from "lucide-react";
import { useLogStore } from "../stores/useLogStore";
import { useT } from "../i18n";

interface StatusBarProps {
  pageLabel: string;
  version: string;
  onOpenLogs: () => void;
  onOpenHelp: () => void;
  onCheckUpdate: () => void;
  checking: boolean;
}

/** 对外只展示前两位版本号，例如 2.0.0 -> 2.0 */
export function shortVersion(version: string): string {
  return version.split(".").slice(0, 2).join(".");
}

export const StatusBar: React.FC<StatusBarProps> = ({
  pageLabel,
  version,
  onOpenLogs,
  onOpenHelp,
  onCheckUpdate,
  checking,
}) => {
  const t = useT();
  const latest = useLogStore((s) => s.entries[0]);
  const barBtn =
    "px-2 py-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-zinc-800 flex items-center gap-1 transition-colors";

  return (
    <div className="h-8 shrink-0 flex items-center gap-3 px-3 border-t border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900 text-[11px] text-slate-500 dark:text-zinc-400">
      <span className="flex items-center gap-1.5">
        <Circle
          className={`w-2 h-2 ${
            latest?.level === "error"
              ? "fill-red-500 text-red-500"
              : "fill-emerald-500 text-emerald-500"
          }`}
        />
        {latest ? latest.message : t("就绪", "Ready")}
      </span>
      <span className="text-slate-300 dark:text-zinc-700">|</span>
      <span>{pageLabel}</span>
      <div className="ml-auto flex items-center gap-1">
        <span className="font-mono">v{shortVersion(version)}</span>
        <button
          onClick={onCheckUpdate}
          className={barBtn}
          title={t("检查更新", "Check for updates")}
        >
          <RefreshCw className={`w-3 h-3 ${checking ? "animate-spin" : ""}`} />{" "}
          {t("检查更新", "Update")}
        </button>
        <button
          onClick={onOpenLogs}
          className={barBtn}
          title={t("操作日志 (Ctrl+L)", "Activity log (Ctrl+L)")}
        >
          <ScrollText className="w-3 h-3" /> {t("日志", "Log")}
        </button>
        <button
          onClick={onOpenHelp}
          className={barBtn}
          title={t("快捷键 (F1)", "Shortcuts (F1)")}
        >
          <Keyboard className="w-3 h-3" /> {t("快捷键", "Shortcuts")}
        </button>
      </div>
    </div>
  );
};
