import React from "react";
import { Download, X, RefreshCw } from "lucide-react";
import { useT } from "../i18n";
import { shortVersion } from "./StatusBar";

export interface UpdateInfo {
  version: string;
  notes?: string | null;
  currentVersion: string;
}

interface UpdateDialogProps {
  info: UpdateInfo;
  busy: boolean;
  progressText: string;
  onInstall: () => void;
  onLater: () => void;
}

export const UpdateDialog: React.FC<UpdateDialogProps> = ({
  info,
  busy,
  progressText,
  onInstall,
  onLater,
}) => {
  const t = useT();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm">
      <div className="w-[30rem] max-w-[92vw] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between px-5 pt-5">
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <Download className="w-4 h-4 text-emerald-600" />{" "}
              {t(`发现新版本 v${shortVersion(info.version)}`, `New version v${shortVersion(info.version)}`)}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {t(
                `当前版本 v${shortVersion(info.currentVersion)} → 最新版本 v${shortVersion(info.version)}`,
                `Current v${shortVersion(info.currentVersion)} → latest v${shortVersion(info.version)}`,
              )}
            </p>
          </div>
          <button
            onClick={onLater}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
            aria-label={t("关闭", "Close")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-slate-600 dark:text-zinc-300 mb-1.5">
            {t("更新内容", "What's new")}
          </div>
          <div className="max-h-40 overflow-y-auto rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-3 text-xs whitespace-pre-wrap leading-relaxed text-slate-600 dark:text-zinc-300">
            {info.notes?.trim() || t("本次更新包含功能优化与问题修复。", "This update includes improvements and bug fixes.")}
          </div>
          {progressText && (
            <p className="text-xs text-emerald-600 mt-3 font-mono break-all">{progressText}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 pb-5">
          <button
            disabled={busy}
            onClick={onLater}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 disabled:opacity-40 text-xs font-medium"
          >
            {t("稍后提醒", "Remind me later")}
          </button>
          <button
            disabled={busy}
            onClick={onInstall}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
            {busy ? t("更新中...", "Updating...") : t("立即更新", "Update now")}
          </button>
        </div>
      </div>
    </div>
  );
};
