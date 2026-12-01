import React, { useState } from "react";
import { check } from "@tauri-apps/plugin-updater";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Settings, RefreshCw, Keyboard, Languages } from "lucide-react";
import { useSettingsStore, type ThemeMode, type Lang } from "../stores/useSettingsStore";
import { useT } from "../i18n";
import { shortVersion } from "../components/StatusBar";

const AUTHOR_GITHUB = "https://github.com/SorakageMeiou";

export const SettingsPage: React.FC = () => {
  const t = useT();
  const { theme, uiScaling, language, update } = useSettingsStore();
  const [updateMsg, setUpdateMsg] = useState("");
  const [checking, setChecking] = useState(false);

  const handleCheckUpdate = async () => {
    setChecking(true);
    setUpdateMsg(t("正在检查远端更新...", "Checking for updates..."));
    try {
      const res = await check();
      if (res) {
        setUpdateMsg(
          t(
            `发现新版本 v${shortVersion(res.version)}，准备下载安装...`,
            `New version v${shortVersion(res.version)} found, downloading...`,
          ),
        );
        await res.downloadAndInstall();
        setUpdateMsg(t("更新已安装，请重启应用生效。", "Update installed. Restart to apply."));
      } else {
        setUpdateMsg(t("当前已是最新版本 v2.0", "You are on the latest version v2.0"));
      }
    } catch (e) {
      setUpdateMsg(t(`检查更新失败: ${String(e)}`, `Update check failed: ${String(e)}`));
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto pt-6 space-y-6">
      <h2 className="text-2xl font-bold flex items-center gap-2">
        <Settings className="w-6 h-6 text-emerald-600" /> {t("系统设置", "Settings")}
      </h2>

      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 space-y-6">
        <div>
          <label className="text-sm font-semibold block mb-2">
            {t("界面语言", "Interface language")}
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: "zh", label: "中文" },
                { value: "en", label: "English" },
              ] as { value: Lang; label: string }[]
            ).map((opt) => (
              <button
                key={opt.value}
                onClick={() => update("language", opt.value)}
                className={`py-2 rounded-xl text-sm border flex items-center justify-center gap-2 ${
                  language === opt.value
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-slate-200 dark:border-zinc-700"
                }`}
              >
                <Languages className="w-4 h-4" />
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-zinc-800">
          <label className="text-sm font-semibold block mb-2">{t("外观模式", "Appearance")}</label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: "system", label: t("跟随系统", "System") },
                { value: "light", label: t("浅色模式", "Light") },
                { value: "dark", label: t("深色模式", "Dark") },
              ] as { value: ThemeMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.value}
                onClick={() => update("theme", opt.value)}
                className={`py-2 rounded-xl text-sm border ${
                  theme === opt.value
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-slate-200 dark:border-zinc-700"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-sm font-semibold block mb-2">
            {t("界面缩放（实时生效）", "Interface scale (live)")}
          </label>
          <div className="grid grid-cols-5 gap-2">
            {[0.85, 1.0, 1.15, 1.25, 1.4].map((scale) => (
              <button
                key={scale}
                onClick={() => update("uiScaling", scale)}
                className={`py-2 rounded-xl text-xs font-mono border ${
                  uiScaling === scale
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-slate-200 dark:border-zinc-700"
                }`}
              >
                {Math.round(scale * 100)}%
              </button>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Keyboard className="w-4 h-4 text-slate-500" /> {t("窗口内快捷键", "In-app shortcuts")}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs text-slate-500 font-mono">
            <div>Ctrl + O : {t("打开文件", "Open file")}</div>
            <div>Ctrl + S : {t("保存 / 执行", "Save / run")}</div>
            <div>Ctrl + B : {t("批量文件夹", "Batch folder")}</div>
            <div>Ctrl + Shift + C : {t("清空", "Clear")}</div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
              {updateMsg || "WeixinMP Tools v2.0"}
            </div>
            <button
              onClick={() => openUrl(AUTHOR_GITHUB).catch(() => window.open(AUTHOR_GITHUB, "_blank"))}
              className="text-xs text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 inline-flex items-center gap-1"
            >
              {t("作者: SorakageMeiou (GitHub ↗)", "Author: SorakageMeiou (GitHub ↗)")}
            </button>
          </div>
          <button
            disabled={checking}
            onClick={handleCheckUpdate}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />{" "}
            {t("检查更新", "Check for updates")}
          </button>
        </div>
      </div>
    </div>
  );
};
