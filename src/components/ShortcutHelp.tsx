import React from "react";
import { Keyboard, X } from "lucide-react";
import { useT } from "../i18n";

export const ShortcutHelp: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const t = useT();

  const ROWS: { keys: string; desc: string }[] = [
    { keys: "Ctrl + O", desc: t("打开图片 / 选择文件", "Open image / choose file") },
    { keys: "Ctrl + S", desc: t("保存 / 执行当前操作", "Save / run current action") },
    { keys: "Ctrl + B", desc: t("批量处理文件夹", "Batch process a folder") },
    { keys: "Ctrl + Shift + C", desc: t("清空当前内容", "Clear current content") },
    { keys: "Ctrl + L", desc: t("打开 / 关闭操作日志", "Toggle activity log") },
    { keys: "Ctrl + 1 ~ 9", desc: t("快速切换左侧功能页", "Jump to sidebar page") },
    { keys: "F1", desc: t("打开本快捷键帮助", "Open this shortcut help") },
    { keys: "Esc", desc: t("关闭弹窗 / 取消当前对话框", "Close dialog / cancel") },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-[30rem] max-w-[92vw] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-zinc-800">
          <h3 className="text-base font-bold flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-emerald-600" /> {t("快捷键一览", "Keyboard shortcuts")}
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
            aria-label={t("关闭", "Close")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-1.5">
          {ROWS.map((r) => (
            <div key={r.keys} className="flex items-center justify-between text-xs py-1">
              <span className="font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700">
                {r.keys}
              </span>
              <span className="text-slate-500">{r.desc}</span>
            </div>
          ))}
        </div>
        <div className="px-5 pb-5">
          <button
            onClick={onClose}
            className="w-full py-2 rounded-xl bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
          >
            {t("知道了", "Got it")}
          </button>
        </div>
      </div>
    </div>
  );
};
