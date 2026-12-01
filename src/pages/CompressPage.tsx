import React, { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { FilePlus2, FolderOpen, Play, Square, Trash2, Sparkles, ExternalLink } from "lucide-react";
import {
  cancelCompressTask,
  listImagesInDir,
  listImagesRecursive,
  runCompressBatch,
  type CompressProgress,
  type CompressSummary,
} from "../api/tauri";
import { useSettingsStore } from "../stores/useSettingsStore";
import { useT } from "../i18n";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CompressPage: React.FC = () => {
  const t = useT();
  const { compressQuality, compressPngStrategy, compressIncludeSubdirs, update } =
    useSettingsStore();
  const [maxMb, setMaxMb] = useState(5.0);
  const [format, setFormat] = useState<"Original" | "Jpg" | "WebP">("Original");
  const [stripExif, setStripExif] = useState(true);
  const [keepHd1080, setKeepHd1080] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<CompressProgress | null>(null);
  const [summary, setSummary] = useState<CompressSummary | null>(null);
  const [statusText, setStatusText] = useState("");

  const addFiles = async () => {
    const selected = await open({
      multiple: true,
      filters: [{ name: t("图片", "Images"), extensions: ["jpg", "jpeg", "png", "webp"] }],
    });
    if (Array.isArray(selected)) {
      setFiles((prev) => Array.from(new Set([...prev, ...selected])));
    } else if (typeof selected === "string") {
      setFiles((prev) => Array.from(new Set([...prev, selected])));
    }
  };

  const addFolder = async () => {
    const dir = await open({ directory: true });
    if (typeof dir === "string") {
      const imgs = compressIncludeSubdirs
        ? await listImagesRecursive(dir)
        : await listImagesInDir(dir);
      setFiles((prev) => Array.from(new Set([...prev, ...imgs])));
    }
  };

  const handleRun = async () => {
    if (files.length === 0) return;
    setRunning(true);
    setProgress(null);
    setSummary(null);
    setStatusText(t("正在批量压缩...", "Compressing..."));
    try {
      const res = await runCompressBatch(
        files,
        {
          quality: compressQuality,
          maxMb,
          format,
          stripExif,
          keepHd1080,
          pngStrategy: compressPngStrategy,
        },
        (p) => setProgress(p),
      );
      setSummary(res);
      setStatusText(
        res.cancelled
          ? t(`已取消 (已完成 ${res.succeeded} 个)`, `Cancelled (${res.succeeded} done)`)
          : t(
              `完成！成功 ${res.succeeded} 个，失败 ${res.failed} 个`,
              `Done: ${res.succeeded} succeeded, ${res.failed} failed`,
            ),
      );
      if (res.succeeded === 1 && res.lastOutputDir) {
        await openPath(res.lastOutputDir).catch(() => {});
      }
    } catch (e) {
      setStatusText(t(`压缩出错: ${String(e)}`, `Compress failed: ${String(e)}`));
    } finally {
      setRunning(false);
    }
  };

  const pct =
    progress && progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  const savedPercent =
    summary && summary.totalInputBytes > 0
      ? Math.max(
          0,
          ((summary.totalInputBytes - summary.totalOutputBytes) / summary.totalInputBytes) * 100,
        )
      : 0;

  return (
    <div className="h-full flex gap-5">
      <div className="w-80 shrink-0 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5 space-y-5 overflow-y-auto">
        <h2 className="text-lg font-bold">{t("图片压缩", "Image compression")}</h2>

        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 space-y-1.5">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={keepHd1080}
              onChange={(e) => setKeepHd1080(e.target.checked)}
              className="mt-0.5 accent-emerald-600"
            />
            <div>
              <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> {t("公众号大图清晰模式", "WeChat HD mode")}
              </div>
              <p className="text-[11px] text-emerald-700/80 dark:text-emerald-200/75 mt-0.5 leading-relaxed">
                {t(
                  "保证图片最大宽度为 1080px，超宽图片自动等比例高质量缩放，避免上传公众号被二次压缩变糊。",
                  "Keeps max width at 1080px; wider images are downscaled with high quality to avoid re-compression blur.",
                )}
              </p>
            </div>
          </label>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span>{t("目标质量", "Target quality")}</span>
            <span className="font-mono">{compressQuality}</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={compressQuality}
            onChange={(e) => update("compressQuality", Number(e.target.value))}
            className="w-full accent-emerald-600"
          />
        </div>

        <div>
          <label className="text-xs font-medium block mb-1">
            {t("单图最大体积 (MB)", "Max size per image (MB)")}
          </label>
          <input
            type="number"
            step="0.5"
            min="0.1"
            value={maxMb}
            onChange={(e) => setMaxMb(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-transparent text-sm"
          />
        </div>

        <div>
          <label className="text-xs font-medium block mb-1.5">{t("输出格式", "Output format")}</label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                [t("原图格式", "Original"), "Original"],
                ["Jpg", "Jpg"],
                ["WebP", "WebP"],
              ] as const
            ).map(([label, value]) => (
              <button
                key={value}
                onClick={() => setFormat(value)}
                className={`py-1.5 rounded-lg text-xs font-medium border ${
                  format === value
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-slate-200 dark:border-zinc-700"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-xs font-medium block mb-1.5">{t("PNG 处理策略", "PNG strategy")}</label>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ["auto", t("自动转 JPEG", "Convert to JPEG"), t("体积更小", "Smaller")],
                ["keep", t("保持 PNG", "Keep PNG"), t("保留透明", "Keep alpha")],
              ] as const
            ).map(([value, label, hint]) => (
              <button
                key={value}
                onClick={() => update("compressPngStrategy", value)}
                className={`py-1.5 rounded-lg text-xs font-medium border leading-tight ${
                  compressPngStrategy === value
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-slate-200 dark:border-zinc-700"
                }`}
              >
                <div>{label}</div>
                <div className="text-[10px] opacity-70">{hint}</div>
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={compressIncludeSubdirs}
            onChange={(e) => update("compressIncludeSubdirs", e.target.checked)}
            className="accent-emerald-600"
          />
          {t("包含子目录", "Include subfolders")}
        </label>

        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={stripExif}
            onChange={(e) => setStripExif(e.target.checked)}
            className="accent-emerald-600"
          />
          {t("移除 Exif 元数据（隐私保护）", "Strip EXIF metadata (privacy)")}
        </label>
      </div>

      <div className="flex-1 flex flex-col gap-4 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={addFiles}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium flex items-center gap-1.5"
          >
            <FilePlus2 className="w-4 h-4" /> {t("添加文件", "Add files")}
          </button>
          <button
            onClick={addFolder}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-xs font-medium flex items-center gap-1.5"
          >
            <FolderOpen className="w-4 h-4" /> {t("添加文件夹", "Add folder")}
          </button>
          <button
            onClick={() => {
              setFiles([]);
              setSummary(null);
            }}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 text-xs flex items-center gap-1"
          >
            <Trash2 className="w-4 h-4" /> {t("清空", "Clear")}
          </button>

          <div className="ml-auto flex items-center gap-2">
            {running ? (
              <button
                onClick={() => cancelCompressTask()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" /> {t("取消任务", "Cancel")}
              </button>
            ) : (
              <button
                disabled={files.length === 0}
                onClick={handleRun}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> {t(`开始压缩 (${files.length})`, `Compress (${files.length})`)}
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200 dark:border-zinc-800 p-3 font-mono text-xs space-y-1 bg-slate-50 dark:bg-zinc-950">
          {files.length === 0 ? (
            <p className="text-slate-400">{t("暂无待处理图片...", "No images queued...")}</p>
          ) : (
            files.map((f) => (
              <div key={f} className="truncate text-slate-600 dark:text-zinc-300">
                {f}
              </div>
            ))
          )}
        </div>

        {summary && summary.succeeded > 0 && (
          <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-xs">
            <div className="flex items-center gap-4 text-emerald-800 dark:text-emerald-300 font-mono">
              <span>{t("压缩前", "Before")}: {formatSize(summary.totalInputBytes)}</span>
              <span>{t("压缩后", "After")}: {formatSize(summary.totalOutputBytes)}</span>
              <span className="font-bold">
                {t(`节省 ${savedPercent.toFixed(1)}%`, `Saved ${savedPercent.toFixed(1)}%`)}
              </span>
            </div>
            {summary.lastOutputDir && (
              <button
                onClick={() => openPath(summary.lastOutputDir!).catch(() => {})}
                className="text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1 hover:underline"
              >
                {t("打开输出目录", "Open output folder")} <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-500">
            <span>{statusText || t("就绪", "Ready")}</span>
            {progress && (
              <span>
                {progress.completed} / {progress.total} ({pct}%)
              </span>
            )}
          </div>
          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-150"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
