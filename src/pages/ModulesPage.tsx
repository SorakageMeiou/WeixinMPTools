import React, { useEffect, useState } from "react";
import { Blocks, RefreshCw, Download, Trash2, ShieldCheck } from "lucide-react";
import {
  fetchRemoteManifest,
  installOptionalModule,
  uninstallOptionalModule,
  type DownloadProgress,
  type ModuleStatusView,
} from "../api/tauri";
import { useSettingsStore } from "../stores/useSettingsStore";
import { useT } from "../i18n";

export const ModulesPage: React.FC = () => {
  const t = useT();
  const { manifestUrl, strictSignature, update } = useSettingsStore();
  const [modules, setModules] = useState<ModuleStatusView[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<Record<string, DownloadProgress>>({});

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchRemoteManifest(manifestUrl, strictSignature);
      setModules(list);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleInstall = async (mod: ModuleStatusView) => {
    setError(null);
    try {
      await installOptionalModule(mod.entry, (prog) => {
        setDownloads((prev) => ({ ...prev, [prog.moduleId]: prog }));
      });
      await refresh();
    } catch (e) {
      setError(
        t(
          `安装 ${mod.entry.name} 失败: ${String(e)}`,
          `Failed to install ${mod.entry.name}: ${String(e)}`,
        ),
      );
    } finally {
      setDownloads((prev) => {
        const copy = { ...prev };
        delete copy[mod.entry.id];
        return copy;
      });
    }
  };

  const handleUninstall = async (mod: ModuleStatusView) => {
    await uninstallOptionalModule(mod.entry);
    await refresh();
  };

  const formatMB = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold flex items-center gap-2">
            <Blocks className="w-6 h-6 text-emerald-600" /> {t("内置网络可选模块中心", "Optional module center")}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {t(
              "支持断点续传、Ed25519 签名验证与 SHA-256 校验；下载后离线缓存于本地安全目录",
              "Resumable downloads with Ed25519 signature and SHA-256 verification; cached locally for offline use",
            )}
          </p>
        </div>
        <button
          disabled={loading}
          onClick={refresh}
          className="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />{" "}
          {t("刷新清单", "Refresh list")}
        </button>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 space-y-3">
        <div className="flex gap-2">
          <input
            value={manifestUrl}
            onChange={(e) => update("manifestUrl", e.target.value)}
            placeholder={t("远端 manifest.json 地址", "Remote manifest.json URL")}
            className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-transparent text-xs font-mono"
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-400 cursor-pointer">
          <input
            type="checkbox"
            checked={strictSignature}
            onChange={(e) => update("strictSignature", e.target.checked)}
            className="accent-emerald-600"
          />
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          {t(
            "强制校验 Manifest Ed25519 数字签名（生产环境推荐开启）",
            "Require Ed25519 signature on manifest (recommended)",
          )}
        </label>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-xs text-red-600 dark:text-red-300 break-all">
          {error}
        </div>
      )}

      <div className="grid gap-4">
        {modules.map((mod) => {
          const dl = downloads[mod.entry.id];
          const pct =
            dl && dl.totalBytes > 0
              ? Math.min(100, Math.round((dl.downloadedBytes / dl.totalBytes) * 100))
              : 0;

          return (
            <div
              key={mod.entry.id}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 flex items-center justify-between gap-4"
            >
              <div className="space-y-1 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-base">{mod.entry.name}</h3>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 font-mono">
                    v{mod.entry.version}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    {mod.entry.kind === "onnx_model"
                      ? t("ONNX AI 模型", "ONNX AI model")
                      : mod.entry.kind === "onnx_runtime"
                        ? t("ONNX 运行时", "ONNX runtime")
                        : t("WASM 沙箱插件", "WASM plugin")}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{mod.entry.description}</p>
                <p className="text-[11px] text-slate-400 font-mono">
                  {t(
                    `文件: ${mod.entry.fileName} · 大小: ${formatMB(mod.entry.sizeBytes)}`,
                    `File: ${mod.entry.fileName} · Size: ${formatMB(mod.entry.sizeBytes)}`,
                  )}
                </p>

                {dl && (
                  <div className="pt-2 space-y-1">
                    <div className="flex justify-between text-[11px] text-emerald-600">
                      <span>
                        {dl.stage === "verifying"
                          ? t("正在进行 SHA-256 校验...", "Verifying SHA-256...")
                          : t("下载中...", "Downloading...")}
                      </span>
                      <span>{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                      <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )}
              </div>

              <div className="shrink-0">
                {mod.installed ? (
                  <button
                    onClick={() => handleUninstall(mod)}
                    className="px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 text-red-600 dark:text-red-300 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> {t("卸载缓存", "Remove")}
                  </button>
                ) : (
                  <button
                    disabled={!!dl || !mod.compatible}
                    onClick={() => handleInstall(mod)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />{" "}
                    {dl ? t("下载中...", "Downloading...") : t("按需下载", "Download")}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
